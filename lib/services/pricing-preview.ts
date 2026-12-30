import { ObjectId, type Db } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { assertCurrency, legacyPriceToMinor, minorToMajor } from "@/lib/domain/money/money";
import type { ExchangeRateSnapshot, SupportedCurrency } from "@/lib/domain/money/types";
import { calculateOccupancyCharges } from "@/lib/domain/dynamic-pricing/occupancy";
import { resolveNightWithExplanation } from "@/lib/domain/dynamic-pricing/resolve";
import { summarizeCancellationPolicy } from "@/lib/domain/rate-plans/cancellation";
import { mealPlanLabel } from "@/lib/domain/rate-plans/meals";
import { convertIfNeeded, percentOfMinor } from "@/lib/domain/rate-plans/money";
import { calculateDepositPreview } from "@/lib/domain/rate-plans/payment";
import { planAppliesToTarget, type RoomBaseSource, type VillaBaseSource } from "@/lib/domain/rate-plans/pricing";
import { evaluateRatePlanEligibility } from "@/lib/domain/rate-plans/restrictions";
import type { AccommodationTarget } from "@/lib/domain/rate-plans/types";
import type { RoomTypeDocument } from "@/lib/domain/rooms/types";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { loadActivePricingRules, selectOccupancyRule } from "@/lib/services/dynamic-pricing";
import { loadAllPlans } from "@/lib/services/rate-plans";
import { getVillaConfiguration } from "@/lib/services/villa-inventory";
import { pricingPreviewSchema, type PricingPreviewInput } from "@/lib/validation/rate-plans";

export type InventoryWriteCounts = {
  bookings: number;
  roomBlocks: number;
  inventoryNights: number;
  payments: number;
  reservationItems: number;
};

export async function countInventoryWrites(db: Db): Promise<InventoryWriteCounts> {
  const [bookings, roomBlocks, inventoryNights, payments, reservationItems] = await Promise.all([
    db.collection(COLLECTION_NAMES.bookings).countDocuments(),
    db.collection(COLLECTION_NAMES.roomBlocks).countDocuments(),
    db.collection(COLLECTION_NAMES.inventoryNights).countDocuments(),
    db.collection(COLLECTION_NAMES.payments).countDocuments(),
    db.collection(COLLECTION_NAMES.reservationItems).countDocuments(),
  ]);
  return { bookings, roomBlocks, inventoryNights, payments, reservationItems };
}

function fxSnapshot(
  from: SupportedCurrency,
  to: SupportedCurrency,
  rates: Array<{ from: SupportedCurrency; to: SupportedCurrency; rate: string; updatedAt: string }>
): ExchangeRateSnapshot | null {
  if (from === to) return null;
  const direct = rates.find((rate) => rate.from === from && rate.to === to);
  if (direct) return { from, to, rate: direct.rate, asOf: direct.updatedAt };
  const inverse = rates.find((rate) => rate.from === to && rate.to === from);
  if (inverse) {
    const value = Number(inverse.rate);
    if (!Number.isFinite(value) || value <= 0) return null;
    return { from, to, rate: String(1 / value), asOf: inverse.updatedAt };
  }
  return null;
}

function feeState(percent: number | null): "unconfigured" | "configured_zero" | "configured" {
  if (percent == null) return "unconfigured";
  if (percent === 0) return "configured_zero";
  return "configured";
}

function convertMinor(
  amountMinor: number,
  from: SupportedCurrency,
  to: SupportedCurrency,
  fx: ExchangeRateSnapshot | null
): number {
  if (from === to) return amountMinor;
  return convertIfNeeded({ amountMinor, currency: from }, to, fx).amountMinor;
}

export async function previewPricing(db: Db, raw: unknown) {
  const input: PricingPreviewInput = pricingPreviewSchema.parse(raw);
  const settings = await getBookingSettings(db);
  const quoteCurrency = assertCurrency(input.currency);
  const plans = await loadAllPlans(db);
  const plansById = new Map(plans.map((plan) => [plan._id.toString(), plan]));
  const rules = await loadActivePricingRules(db);

  const target: AccommodationTarget =
    input.accommodation.kind === "room_type"
      ? { kind: "room_type", roomTypeId: input.accommodation.roomTypeId }
      : { kind: "entire_villa", villaConfigurationId: input.accommodation.villaConfigurationId };

  let room: RoomBaseSource | null = null;
  let villa: VillaBaseSource | null = null;
  let accommodationName = "";
  let maxGuests: number | null = null;

  if (target.kind === "room_type") {
    if (!ObjectId.isValid(target.roomTypeId)) {
      throw new DomainError("MISSING_ROOM_TYPE", "Invalid room type.");
    }
    const doc = (await db.collection(roomsCollectionName()).findOne({ _id: new ObjectId(target.roomTypeId) })) as
      | RoomTypeDocument
      | null;
    if (!doc) throw new DomainError("MISSING_ROOM_TYPE", "The selected room type was not found.");
    const currency = assertCurrency(String(doc.currency || "USD"));
    room = {
      roomTypeId: doc._id.toString(),
      name: doc.name,
      pricePerNight: Number(doc.pricePerNight || 0),
      basePriceMinor: doc.basePriceMinor ?? null,
      currency,
    };
    accommodationName = doc.name;
    maxGuests = doc.maxGuests;
  } else {
    const config = await getVillaConfiguration(db);
    if (!config || config._id.toString() !== target.villaConfigurationId) {
      throw new DomainError("INCOMPLETE_VILLA_CONFIGURATION", "Entire villa configuration was not found.");
    }
    villa = {
      villaConfigurationId: config._id.toString(),
      name: config.publicDisplayName || config.name,
      basePriceMinor: config.basePriceMinor ?? null,
      currency: config.currency || settings.baseCurrency,
    };
    accommodationName = villa.name;
    maxGuests = config.maxGuests ?? null;
  }

  if (maxGuests != null && input.guests > maxGuests) {
    throw new DomainError("VALIDATION_ERROR", `Guest count exceeds the configured capacity of ${maxGuests}.`);
  }

  const selected = input.ratePlanIds?.length
    ? plans.filter((plan) => input.ratePlanIds!.includes(plan._id.toString()))
    : plans.filter((plan) => plan.lifecycleStatus !== "archived" && (input.includeDrafts || plan.lifecycleStatus === "active"));

  const results = [];

  for (const plan of selected) {
    const reasons: string[] = [];
    if (!planAppliesToTarget(plan, target)) {
      reasons.push("This plan does not apply to the selected accommodation.");
    }
    if (plan.lifecycleStatus === "archived") {
      reasons.push("Archived plans cannot be previewed as sellable offers.");
    }

    const eligibility = evaluateRatePlanEligibility(plan.restrictions, {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      bookingDate: input.bookingDate,
      globalMaxStayNights: settings.maxStayNights,
      globalMinStayNights: settings.minStayNights,
    });
    reasons.push(...eligibility.reasons);

    let pricingError: string | null = null;
    let parentNightlyMinor: number | null = null;
    let adjustmentLabel: string | null = null;
    let chain: Array<{ planId: string; planName: string; nightlyMinor: number }> = [];
    let fx: ExchangeRateSnapshot | null = null;
    let nightlyBreakdown: Array<Record<string, unknown>> = [];
    let accommodationSubtotalMinor: number | null = null;
    let occupancyStayMinor = 0;
    let occupancyCurrency: SupportedCurrency | null = null;
    let occupancyExplanation: string[] = [];

    if (reasons.length === 0) {
      try {
        if (plan.currency !== quoteCurrency) {
          fx = fxSnapshot(plan.currency, quoteCurrency, settings.exchangeRates);
          if (!fx) {
            throw new DomainError("EXCHANGE_RATE_REQUIRED", `Missing exchange rate for ${plan.currency} → ${quoteCurrency}.`);
          }
        }

        const occupancyRule = selectOccupancyRule(rules.occupancy, {
          roomTypeId: target.kind === "room_type" ? target.roomTypeId : null,
          villaConfigurationId: target.kind === "entire_villa" ? target.villaConfigurationId : null,
          ratePlanId: plan._id.toString(),
        });
        const occupancy = calculateOccupancyCharges(occupancyRule, {
          guests: input.guests,
          adults: input.adults,
          children: input.children,
          infants: input.infants,
          childAges: input.childAges,
          infantAges: input.infantAges,
          maxGuests,
          nights: eligibility.nights,
          mealPlan: plan.mealPlan,
          settingsChildAgeMax: settings.childPolicy.childAgeMax,
          settingsInfantAgeMax: settings.childPolicy.infantAgeMax,
        });
        occupancyExplanation = occupancy.explanation;
        occupancyStayMinor = occupancy.stayTotalMinor;
        occupancyCurrency = occupancyRule?.currency || plan.currency;

        let adminQuoteOverride = null;
        if (input.adminQuoteOverride) {
          const amountMinor =
            input.adminQuoteOverride.amountMinor ??
            (input.adminQuoteOverride.amountMajor != null
              ? Math.round(input.adminQuoteOverride.amountMajor * 100)
              : null);
          if (amountMinor == null) {
            throw new DomainError("VALIDATION_ERROR", "Admin quote override requires an amount.");
          }
          adminQuoteOverride = { amountMinor, reason: input.adminQuoteOverride.reason };
        }

        const nights = eligibility.nightKeys.map((dateKey) =>
          resolveNightWithExplanation(
            {
              plan,
              plansById,
              target,
              room,
              villa,
              seasons: rules.seasons,
              dailyRates: rules.dailyRates,
              weekend: rules.weekend,
              timeZone: settings.propertyTimezone,
              adminQuoteOverride,
            },
            dateKey,
            occupancy.perNightMinor
          )
        );

        parentNightlyMinor = plan.parentRatePlanId
          ? nights[0]?.ratePlanNightlyMinor ?? null
          : null;
        adjustmentLabel = nights[0]?.derivedAdjustment ?? null;
        chain = [];

        nightlyBreakdown = nights.map((night) => {
          const convertedAccommodation = convertMinor(night.accommodationMinor, plan.currency, quoteCurrency, fx);
          const convertedOccupancy = convertMinor(night.occupancyExtrasMinor, occupancyRule?.currency || plan.currency, quoteCurrency, fx);
          const convertedFinal = convertedAccommodation + convertedOccupancy;
          return {
            dateKey: night.dateKey,
            weekday: night.weekday,
            amountMinor: convertedFinal,
            amountMajor: minorToMajor(convertedFinal),
            baseRateMinor: convertMinor(night.baseRateMinor, plan.currency, quoteCurrency, fx),
            ratePlanNightlyMinor: convertMinor(night.ratePlanNightlyMinor, plan.currency, quoteCurrency, fx),
            season: night.season,
            weekend: night.weekend,
            dailyOverride: night.dailyOverride,
            derivedAdjustment: night.derivedAdjustment,
            occupancyExtrasMinor: convertedOccupancy,
            accommodationMinor: convertedAccommodation,
            finalNightlyMinor: convertedFinal,
            source: night.source,
            rounding: night.rounding,
            explanation: night.explanation,
          };
        });

        const convertedAccommodation = nightlyBreakdown.reduce(
          (sum, night) => sum + Number(night.accommodationMinor || 0),
          0
        );
        const convertedOccupancyStay = convertMinor(
          occupancyStayMinor,
          occupancyRule?.currency || plan.currency,
          quoteCurrency,
          fx
        );
        accommodationSubtotalMinor = convertedAccommodation + convertedOccupancyStay;
      } catch (error) {
        pricingError = error instanceof DomainError ? error.message : "Unable to calculate this rate.";
        reasons.push(pricingError);
      }
    }

    let eligible = reasons.length === 0 && accommodationSubtotalMinor != null && eligibility.nights > 0;
    const nights = eligibility.nights;
    const subtotalMinor = eligible ? accommodationSubtotalMinor : null;
    const firstNight = nightlyBreakdown[0] as { amountMinor?: number; accommodationMinor?: number } | undefined;
    const convertedNightlyMinor = firstNight?.accommodationMinor ?? null;

    const taxState = feeState(settings.taxPercent);
    const serviceState = feeState(settings.serviceChargePercent);
    const taxesMinor =
      subtotalMinor != null && taxState !== "unconfigured" ? percentOfMinor(subtotalMinor, Math.round((settings.taxPercent || 0) * 100)) : null;
    const serviceMinor =
      subtotalMinor != null && serviceState !== "unconfigured"
        ? percentOfMinor(subtotalMinor, Math.round((settings.serviceChargePercent || 0) * 100))
        : null;
    const completeTotal = taxState !== "unconfigured" && serviceState !== "unconfigured";
    const totalMinor =
      subtotalMinor != null ? subtotalMinor + (taxesMinor || 0) + (serviceMinor || 0) : null;

    let deposit = null;
    if (eligible && totalMinor != null) {
      try {
        deposit = calculateDepositPreview({ policy: plan.paymentPolicy, stayTotalMinor: totalMinor });
      } catch (error) {
        reasons.push(error instanceof DomainError ? error.message : "Unable to calculate deposit.");
        eligible = false;
      }
    }

    const parent = plan.parentRatePlanId ? plansById.get(plan.parentRatePlanId.toString()) : null;

    results.push({
      ratePlanId: plan._id.toString(),
      publicName: plan.publicName,
      code: plan.code,
      lifecycleStatus: plan.lifecycleStatus,
      eligible: reasons.length === 0 && eligible,
      ineligibilityReasons: reasons,
      pricingMode: plan.pricingMode,
      parentPlanId: parent?._id.toString() ?? null,
      parentPlanName: parent?.publicName ?? null,
      parentNightlyMinor,
      parentNightlyMajor: parentNightlyMinor != null ? minorToMajor(parentNightlyMinor) : null,
      adjustmentLabel,
      baseNightlyMinor: room
        ? legacyPriceToMinor(room.pricePerNight, room.currency).amountMinor
        : villa?.basePriceMinor ?? null,
      effectiveNightlyMinor: convertedNightlyMinor,
      effectiveNightlyMajor: convertedNightlyMinor != null ? minorToMajor(convertedNightlyMinor) : null,
      quotedNightlyMinor: convertedNightlyMinor,
      quotedNightlyMajor: convertedNightlyMinor != null ? minorToMajor(convertedNightlyMinor) : null,
      nights,
      nightlyBreakdown: eligible ? nightlyBreakdown : [],
      occupancyExtrasMinor:
        occupancyCurrency && occupancyCurrency !== quoteCurrency
          ? convertMinor(occupancyStayMinor, occupancyCurrency, quoteCurrency, fx)
          : occupancyStayMinor,
      occupancyExplanation,
      accommodationSubtotalMinor: subtotalMinor,
      accommodationSubtotalMajor: subtotalMinor != null ? minorToMajor(subtotalMinor) : null,
      staySubtotalMinor: subtotalMinor,
      staySubtotalMajor: subtotalMinor != null ? minorToMajor(subtotalMinor) : null,
      taxes: {
        state: taxState,
        amountMinor: taxesMinor,
        amountMajor: taxesMinor != null ? minorToMajor(taxesMinor) : null,
      },
      serviceCharges: {
        state: serviceState,
        amountMinor: serviceMinor,
        amountMajor: serviceMinor != null ? minorToMajor(serviceMinor) : null,
      },
      totalMinor,
      totalMajor: totalMinor != null ? minorToMajor(totalMinor) : null,
      totalKind: completeTotal ? "complete_configured_total" : "accommodation_only",
      deposit: deposit
        ? {
            requiredDepositMinor: deposit.requiredDepositMinor,
            requiredDepositMajor: minorToMajor(deposit.requiredDepositMinor),
            remainingAmountMinor: deposit.remainingAmountMinor,
            remainingAmountMajor: minorToMajor(deposit.remainingAmountMinor),
            prepayment: deposit.prepayment,
          }
        : null,
      currency: quoteCurrency,
      planCurrency: plan.currency,
      fx: fx
        ? { from: fx.from, to: fx.to, rate: fx.rate, asOf: fx.asOf }
        : plan.currency !== quoteCurrency
          ? { missing: true, from: plan.currency, to: quoteCurrency }
          : null,
      mealPlan: {
        label: mealPlanLabel(plan.mealPlan),
        includedMeals: plan.mealPlan.includedMeals,
        guestDescription: plan.mealPlan.guestDescription,
      },
      cancellationSummary: summarizeCancellationPolicy(plan.cancellationPolicy, settings.propertyTimezone),
      restrictions: plan.restrictions,
      chain,
    });
  }

  return {
    previewOnly: true,
    inventoryHeld: false,
    bookingCreated: false,
    publicRatePlansActivated: false,
    notice: "Pricing preview only. No inventory is held and no booking is created.",
    availabilityClaim: "Sellable availability is not claimed by this pricing preview.",
    accommodation: {
      kind: target.kind,
      name: accommodationName,
      maxGuests,
    },
    stay: {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      bookingDate: input.bookingDate,
      guests: input.guests,
      adults: input.adults ?? null,
      children: input.children ?? null,
      infants: input.infants ?? null,
    },
    currency: quoteCurrency,
    timezone: settings.propertyTimezone,
    precedence: [
      "admin_quote_override",
      "daily_override",
      "seasonal_rate",
      "weekend_adjustment",
      "rate_plan",
      "room_base",
      "occupancy_extras",
      "configured_taxes_and_service",
    ],
    results,
  };
}
