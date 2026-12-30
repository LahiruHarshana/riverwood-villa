import { DomainError } from "@/lib/domain/errors";
import { applyRateAdjustment } from "@/lib/domain/dynamic-pricing/adjustments";
import { weekdayForDateKey } from "@/lib/domain/dynamic-pricing/dates";
import { selectSeasonForNight } from "@/lib/domain/dynamic-pricing/seasons";
import { weekendApplies, weekendSkipReason } from "@/lib/domain/dynamic-pricing/weekend";
import type {
  DailyRateDocument,
  NightPriceSource,
  NightlyBreakdownLine,
  SeasonalRateDocument,
  WeekendPricingDocument,
} from "@/lib/domain/dynamic-pricing/types";
import {
  RATE_PLAN_ROUNDING_POLICY,
  applyFixedAdjustment,
  applyPercentAdjustment,
  assertPositiveNightlyMinor,
} from "@/lib/domain/rate-plans/money";
import {
  resolveNightlyRate,
  type RoomBaseSource,
  type VillaBaseSource,
} from "@/lib/domain/rate-plans/pricing";
import type { AccommodationTarget, RatePlanDocument } from "@/lib/domain/rate-plans/types";

export type AdminQuoteOverride = {
  amountMinor: number;
  reason: string;
};

export type DynamicResolveContext = {
  plan: RatePlanDocument;
  plansById: Map<string, RatePlanDocument>;
  target: AccommodationTarget;
  room: RoomBaseSource | null;
  villa: VillaBaseSource | null;
  seasons: SeasonalRateDocument[];
  dailyRates: DailyRateDocument[];
  weekend: WeekendPricingDocument | null;
  timeZone: string;
  adminQuoteOverride?: AdminQuoteOverride | null;
};

function dailyOverrideFor(
  dailyRates: DailyRateDocument[],
  planId: string,
  dateKey: string,
  target: AccommodationTarget
): DailyRateDocument | null {
  return (
    dailyRates.find((rate) => {
      if (rate.ratePlanId.toString() !== planId || rate.dateKey !== dateKey) return false;
      if (target.kind === "entire_villa") {
        return rate.villaConfigurationId?.toString() === target.villaConfigurationId;
      }
      return rate.roomTypeId?.toString() === target.roomTypeId;
    }) || null
  );
}

function resolveAccommodationNight(
  ctx: DynamicResolveContext,
  plan: RatePlanDocument,
  dateKey: string,
  visiting: Set<string>
): {
  amountMinor: number;
  source: NightPriceSource;
  season: NightlyBreakdownLine["season"];
  weekend: NightlyBreakdownLine["weekend"];
  dailyOverride: NightlyBreakdownLine["dailyOverride"];
  derivedAdjustment: string | null;
  ratePlanNightlyMinor: number;
  baseRateMinor: number;
  explanation: string[];
} {
  const planId = plan._id.toString();
  if (visiting.has(planId)) {
    throw new DomainError("CIRCULAR_DEPENDENCY", "Circular rate-plan dependency detected during dynamic price resolution.");
  }
  visiting.add(planId);

  const explanation: string[] = [];
  const planResolution = resolveNightlyRate({
    plan,
    plansById: ctx.plansById,
    target: ctx.target,
    room: ctx.room,
    villa: ctx.villa,
  });
  const baseRateMinor = ctx.room
    ? planResolution.chain[0]?.nightlyMinor ?? planResolution.nightlyMinor
    : planResolution.nightlyMinor;

  if (ctx.adminQuoteOverride) {
    const amountMinor = assertPositiveNightlyMinor(ctx.adminQuoteOverride.amountMinor, "Admin quote override");
    visiting.delete(planId);
    return {
      amountMinor,
      source: "admin_quote_override",
      season: null,
      weekend: null,
      dailyOverride: null,
      derivedAdjustment: planResolution.adjustmentLabel,
      ratePlanNightlyMinor: planResolution.nightlyMinor,
      baseRateMinor,
      explanation: [`Authorized admin quote override: ${ctx.adminQuoteOverride.reason}`],
    };
  }

  const override = dailyOverrideFor(ctx.dailyRates, planId, dateKey, ctx.target);
  if (override) {
    const amountMinor = assertPositiveNightlyMinor(override.amountMinor, "Daily override");
    visiting.delete(planId);
    return {
      amountMinor,
      source: "daily_override",
      season: null,
      weekend: {
        applied: false,
        skippedReason: "Daily override takes precedence; weekend adjustment is not applied.",
        amountMinor: null,
        adjustmentLabel: null,
      },
      dailyOverride: { id: override._id.toString(), amountMinor },
      derivedAdjustment: planResolution.adjustmentLabel,
      ratePlanNightlyMinor: planResolution.nightlyMinor,
      baseRateMinor,
      explanation: [`Daily override ${amountMinor} replaces seasonal, weekend and rate-plan amounts for ${dateKey}.`],
    };
  }

  let current = planResolution.nightlyMinor;
  let derivedAdjustment = planResolution.adjustmentLabel;
  const parentId = plan.parentRatePlanId?.toString() || null;
  if (parentId) {
    const parent = ctx.plansById.get(parentId);
    if (!parent) throw new DomainError("NOT_FOUND", "A parent rate plan in the pricing chain is missing.");
    const parentNight = resolveAccommodationNight(ctx, parent, dateKey, visiting);
    current = applyDerivedFromParent(plan, parentNight.amountMinor);
    derivedAdjustment = planResolution.adjustmentLabel;
    explanation.push(
      `Derived from parent ${parent.publicName} nightly ${parentNight.amountMinor} after parent overrides and seasons.`
    );
  } else {
    explanation.push(`Rate plan nightly ${current} from ${plan.pricingMode}.`);
  }

  const ratePlanNightlyMinor = current;
  let source: NightPriceSource = plan.pricingMode === "room_base" ? "room_base" : "rate_plan";
  let seasonInfo: NightlyBreakdownLine["season"] = null;
  const season = selectSeasonForNight({
    seasons: ctx.seasons,
    dateKey,
    ratePlanId: planId,
    target: ctx.target,
  });
  if (season) {
    if (season.currency !== plan.currency) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `Season "${season.name}" currency ${season.currency} does not match rate plan currency ${plan.currency}.`
      );
    }
    const adjusted = applyRateAdjustment({
      currentMinor: current,
      adjustmentType: season.adjustmentType,
      adjustmentDirection: season.adjustmentDirection,
      amountMinor: season.amountMinor,
      percentBps: season.percentBps,
      currency: plan.currency,
      label: `Season ${season.name}`,
    });
    current = adjusted.amountMinor;
    source = "seasonal_rate";
    seasonInfo = {
      id: season._id.toString(),
      name: season.name,
      code: season.code,
      amountMinor: current,
      adjustmentLabel: adjusted.adjustmentLabel,
    };
    explanation.push(`${adjusted.adjustmentLabel} → ${current}.`);
  }

  let weekendInfo: NightlyBreakdownLine["weekend"] = {
    applied: false,
    skippedReason: null,
    amountMinor: null,
    adjustmentLabel: null,
  };
  if (weekendApplies(ctx.weekend, dateKey, ctx.timeZone) && ctx.weekend) {
    const skip = weekendSkipReason({
      rule: ctx.weekend,
      dateKey,
      timeZone: ctx.timeZone,
      seasonApplied: Boolean(season),
      overrideApplied: false,
    });
    if (skip) {
      weekendInfo = { applied: false, skippedReason: skip, amountMinor: null, adjustmentLabel: null };
      explanation.push(skip);
    } else {
      if (ctx.weekend.currency !== plan.currency) {
        throw new DomainError(
          "VALIDATION_ERROR",
          `Weekend pricing currency ${ctx.weekend.currency} does not match rate plan currency ${plan.currency}.`
        );
      }
      const adjusted = applyRateAdjustment({
        currentMinor: current,
        adjustmentType: ctx.weekend.adjustmentType,
        adjustmentDirection: ctx.weekend.adjustmentDirection,
        amountMinor: ctx.weekend.amountMinor,
        percentBps: ctx.weekend.percentBps,
        currency: plan.currency,
        label: "Weekend",
      });
      current = adjusted.amountMinor;
      source = "weekend_adjustment";
      weekendInfo = {
        applied: true,
        skippedReason: null,
        amountMinor: current,
        adjustmentLabel: adjusted.adjustmentLabel,
      };
      explanation.push(`${adjusted.adjustmentLabel} applied once → ${current}.`);
    }
  }

  visiting.delete(planId);
  return {
    amountMinor: assertPositiveNightlyMinor(current, "Resolved nightly price"),
    source,
    season: seasonInfo,
    weekend: weekendInfo,
    dailyOverride: null,
    derivedAdjustment,
    ratePlanNightlyMinor,
    baseRateMinor,
    explanation,
  };
}

function applyDerivedFromParent(plan: RatePlanDocument, parentNightly: number): number {
  if (plan.pricingMode === "derived_percent") {
    if (!plan.adjustmentDirection || plan.adjustmentPercentBps == null) {
      throw new DomainError("INVALID_ADJUSTMENT", "Percentage adjustments require a direction and value.");
    }
    return applyPercentAdjustment(parentNightly, plan.adjustmentPercentBps, plan.adjustmentDirection);
  }
  if (plan.pricingMode === "derived_fixed") {
    if (!plan.adjustmentDirection || plan.adjustmentAmountMinor == null) {
      throw new DomainError("INVALID_ADJUSTMENT", "Fixed adjustments require a direction and amount.");
    }
    return applyFixedAdjustment(
      parentNightly,
      plan.adjustmentAmountMinor,
      plan.adjustmentDirection,
      plan.currency,
      plan.currency
    );
  }
  throw new DomainError("VALIDATION_ERROR", "Derived pricing requires a derived rate plan.");
}

export function resolveNightWithExplanation(
  ctx: DynamicResolveContext,
  dateKey: string,
  occupancyExtrasMinor: number
): NightlyBreakdownLine {
  const resolved = resolveAccommodationNight(ctx, ctx.plan, dateKey, new Set());
  const finalNightlyMinor = resolved.amountMinor + occupancyExtrasMinor;
  if (finalNightlyMinor < 0) {
    throw new DomainError("INVALID_ADJUSTMENT", "Nightly totals cannot be negative. Invalid calculations are not clamped to zero.");
  }
  return {
    dateKey,
    weekday: weekdayForDateKey(dateKey, ctx.timeZone),
    baseRateMinor: resolved.baseRateMinor,
    ratePlanNightlyMinor: resolved.ratePlanNightlyMinor,
    season: resolved.season,
    weekend: resolved.weekend,
    dailyOverride: resolved.dailyOverride,
    derivedAdjustment: resolved.derivedAdjustment,
    occupancyExtrasMinor,
    accommodationMinor: resolved.amountMinor,
    finalNightlyMinor,
    source: resolved.source,
    rounding: RATE_PLAN_ROUNDING_POLICY,
    explanation: resolved.explanation,
  };
}
