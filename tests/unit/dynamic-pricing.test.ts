import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { DomainError } from "@/lib/domain/errors";
import { applyRateAdjustment } from "@/lib/domain/dynamic-pricing/adjustments";
import { weekdayForDateKey } from "@/lib/domain/dynamic-pricing/dates";
import { calculateOccupancyCharges } from "@/lib/domain/dynamic-pricing/occupancy";
import { resolveNightWithExplanation } from "@/lib/domain/dynamic-pricing/resolve";
import { assertNoAmbiguousSeasonConflicts, selectSeasonForNight } from "@/lib/domain/dynamic-pricing/seasons";
import { weekendSkipReason } from "@/lib/domain/dynamic-pricing/weekend";
import { defaultMealPlan } from "@/lib/domain/rate-plans/defaults";
import type { RatePlanDocument } from "@/lib/domain/rate-plans/types";
import type {
  DailyRateDocument,
  OccupancyRuleDocument,
  SeasonalRateDocument,
  WeekendPricingDocument,
} from "@/lib/domain/dynamic-pricing/types";
import { convertMoney, money } from "@/lib/domain/money/money";

const roomId = new ObjectId();
const planId = new ObjectId();

function plan(): RatePlanDocument {
  return {
    _id: planId,
    code: "STD",
    normalizedCode: "STD",
    publicName: "Standard",
    internalName: "Standard",
    publicDescription: "",
    internalNotes: "",
    lifecycleStatus: "active",
    publicBookingEnabled: false,
    currency: "USD",
    pricingMode: "room_base",
    applicableRoomTypeIds: [roomId],
    appliesToEntireVilla: false,
    villaConfigurationId: null,
    parentRatePlanId: null,
    adjustmentDirection: null,
    adjustmentPercentBps: null,
    adjustmentAmountMinor: null,
    independentRates: [],
    villaIndependentNightlyMinor: null,
    mealPlan: defaultMealPlan(),
    cancellationPolicy: {
      type: "free",
      windows: [],
      noShow: { penaltyType: "none", percentBps: null, amountMinor: null, currency: null },
      cutoffTime: null,
      guestSummary: "",
    },
    paymentPolicy: {
      eligibleMethods: ["pay_at_property"],
      prepayment: "none",
      depositPercentBps: null,
      depositAmountMinor: null,
      depositCurrency: null,
      depositDueDaysBeforeArrival: null,
      instructionsSummary: "",
    },
    restrictions: {
      minNights: null,
      maxNights: null,
      minAdvanceDays: null,
      maxAdvanceDays: null,
      arrivalWeekdays: null,
      departureWeekdays: null,
      saleStartDate: null,
      saleEndDate: null,
      stayStartDate: null,
      stayEndDate: null,
    },
    includedServices: [],
    displayOrder: 0,
    version: 1,
    needsAttention: false,
    attentionReasons: [],
    createdBy: "test",
    updatedBy: "test",
    createdAt: new Date(),
    updatedAt: new Date(),
    archivedAt: null,
    archivedBy: null,
    schemaVersion: 1,
  };
}

function season(partial: Partial<SeasonalRateDocument>): SeasonalRateDocument {
  return {
    _id: partial._id || new ObjectId(),
    name: partial.name || "Peak",
    code: partial.code || "PEAK",
    normalizedCode: partial.normalizedCode || "PEAK",
    startDate: partial.startDate || "2026-08-11",
    endDate: partial.endDate || "2026-08-12",
    applicableRoomTypeIds: partial.applicableRoomTypeIds || [roomId],
    applicableRatePlanIds: partial.applicableRatePlanIds || [planId],
    appliesToEntireVilla: false,
    villaConfigurationId: null,
    adjustmentType: partial.adjustmentType || "fixed_nightly",
    adjustmentDirection: partial.adjustmentDirection ?? null,
    amountMinor: partial.amountMinor ?? 15000,
    percentBps: partial.percentBps ?? null,
    currency: "USD",
    priority: partial.priority ?? 10,
    lifecycleStatus: partial.lifecycleStatus || "active",
    internalNotes: "",
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    createdBy: "test",
    updatedBy: "test",
  };
}

describe("dynamic pricing domain", () => {
  it("rejects equal-priority overlapping seasons and selects higher priority", () => {
    const a = season({ name: "A", code: "A", normalizedCode: "A", priority: 5 });
    const b = season({ name: "B", code: "B", normalizedCode: "B", priority: 5 });
    expect(() => assertNoAmbiguousSeasonConflicts(b, [a])).toThrow(DomainError);
    const higher = season({ name: "C", code: "C", normalizedCode: "C", priority: 20, amountMinor: 16000 });
    expect(() => assertNoAmbiguousSeasonConflicts(higher, [a])).not.toThrow();
    const selected = selectSeasonForNight({
      seasons: [a, higher],
      dateKey: "2026-08-11",
      ratePlanId: planId.toString(),
      target: { kind: "room_type", roomTypeId: roomId.toString() },
    });
    expect(selected?.name).toBe("C");
  });

  it("resolves fixture nights 100, 150, 180 and checkout-exclusive dates", () => {
    const std = plan();
    const peak = season({});
    const override: DailyRateDocument = {
      _id: new ObjectId(),
      roomTypeId: roomId,
      villaConfigurationId: null,
      ratePlanId: planId,
      dateKey: "2026-08-12",
      amountMinor: 18000,
      currency: "USD",
      internalNotes: "",
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      createdBy: "test",
      updatedBy: "test",
    };
    const ctx = {
      plan: std,
      plansById: new Map([[planId.toString(), std]]),
      target: { kind: "room_type" as const, roomTypeId: roomId.toString() },
      room: {
        roomTypeId: roomId.toString(),
        name: "Deluxe",
        pricePerNight: 100,
        currency: "USD" as const,
      },
      villa: null,
      seasons: [peak],
      dailyRates: [override],
      weekend: null,
      timeZone: "Asia/Colombo",
    };
    const nights = ["2026-08-10", "2026-08-11", "2026-08-12"].map((dateKey) => resolveNightWithExplanation(ctx, dateKey, 0));
    expect(nights.map((night) => night.accommodationMinor)).toEqual([10000, 15000, 18000]);
    expect(nights.reduce((sum, night) => sum + night.accommodationMinor, 0)).toBe(43000);
    expect(nights[2].source).toBe("daily_override");
  });

  it("applies weekend stacking once and skips when a daily override exists", () => {
    const weekend: WeekendPricingDocument = {
      _id: "default",
      enabled: true,
      weekdays: [5, 6],
      adjustmentType: "percent",
      adjustmentDirection: "increase",
      amountMinor: null,
      percentBps: 1000,
      currency: "USD",
      stackingPolicy: "after_season",
      lifecycleStatus: "active",
      internalNotes: "",
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      updatedBy: "test",
    };
    expect(weekdayForDateKey("2026-08-14", "Asia/Colombo")).toBe(5);
    expect(
      weekendSkipReason({
        rule: weekend,
        dateKey: "2026-08-14",
        timeZone: "Asia/Colombo",
        seasonApplied: false,
        overrideApplied: true,
      })
    ).toMatch(/Daily override/);
    const std = plan();
    const friday = resolveNightWithExplanation(
      {
        plan: std,
        plansById: new Map([[planId.toString(), std]]),
        target: { kind: "room_type", roomTypeId: roomId.toString() },
        room: { roomTypeId: roomId.toString(), name: "Deluxe", pricePerNight: 100, currency: "USD" },
        villa: null,
        seasons: [],
        dailyRates: [],
        weekend,
        timeZone: "Asia/Colombo",
      },
      "2026-08-14",
      0
    );
    expect(friday.accommodationMinor).toBe(11000);
    expect(friday.weekend?.applied).toBe(true);
  });

  it("charges two extra adults at USD 10 per night without inventing child ages", () => {
    const rule: OccupancyRuleDocument = {
      _id: new ObjectId(),
      name: "Standard occupancy",
      roomTypeId: roomId,
      villaConfigurationId: null,
      ratePlanId: null,
      includedGuests: 2,
      extraAdultAmountMinor: 1000,
      extraChildAmountMinor: null,
      extraInfantAmountMinor: null,
      childAgeMax: null,
      infantAgeMax: null,
      chargeBasis: "per_night",
      currency: "USD",
      mealOccupancyChargeMinor: null,
      lifecycleStatus: "active",
      internalNotes: "",
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      createdBy: "test",
      updatedBy: "test",
    };
    const charges = calculateOccupancyCharges(rule, {
      guests: 4,
      adults: 4,
      children: 0,
      infants: 0,
      maxGuests: 6,
      nights: 3,
      mealPlan: defaultMealPlan(),
      settingsChildAgeMax: null,
      settingsInfantAgeMax: null,
    });
    expect(charges.extraAdults).toBe(2);
    expect(charges.stayTotalMinor).toBe(6000);
    expect(() =>
      calculateOccupancyCharges(rule, {
        guests: 3,
        adults: 2,
        children: 1,
        childAges: [8],
        maxGuests: 6,
        nights: 3,
        mealPlan: defaultMealPlan(),
        settingsChildAgeMax: null,
        settingsInfantAgeMax: null,
      })
    ).toThrow(/age policy is not configured/);
    expect(() =>
      calculateOccupancyCharges(rule, {
        guests: 7,
        adults: 7,
        maxGuests: 6,
        nights: 1,
        mealPlan: defaultMealPlan(),
        settingsChildAgeMax: null,
        settingsInfantAgeMax: null,
      })
    ).toThrow(/capacity/);
  });

  it("rejects negative adjustments and missing FX", () => {
    expect(() =>
      applyRateAdjustment({
        currentMinor: 1000,
        adjustmentType: "fixed_amount",
        adjustmentDirection: "decrease",
        amountMinor: 2000,
        percentBps: null,
        currency: "USD",
        label: "Season",
      })
    ).toThrow(/not clamped/);
    expect(() => convertMoney(money(10000, "USD"), "LKR", null)).toThrow(/Missing exchange rate/);
    expect(convertMoney(money(10000, "USD"), "LKR", { from: "USD", to: "LKR", rate: "300", asOf: "2026-01-01" }).amountMinor).toBe(3000000);
  });
});
