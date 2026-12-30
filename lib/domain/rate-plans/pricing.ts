import { DomainError } from "@/lib/domain/errors";
import { legacyPriceToMinor } from "@/lib/domain/money/money";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import {
  applyFixedAdjustment,
  applyPercentAdjustment,
  assertPositiveNightlyMinor,
} from "@/lib/domain/rate-plans/money";
import { isDerivedMode, walkAncestors, type RatePlanGraphNode } from "@/lib/domain/rate-plans/dependencies";
import type { AccommodationTarget, RatePlanDocument } from "@/lib/domain/rate-plans/types";

export type RoomBaseSource = {
  roomTypeId: string;
  name: string;
  pricePerNight: number;
  basePriceMinor?: number | null;
  currency: SupportedCurrency;
};

export type VillaBaseSource = {
  villaConfigurationId: string;
  name: string;
  basePriceMinor?: number | null;
  currency?: SupportedCurrency | string | null;
};

export type NightlyResolution = {
  nightlyMinor: number;
  currency: SupportedCurrency;
  source: RatePlanDocument["pricingMode"] | "parent";
  parentNightlyMinor: number | null;
  adjustmentLabel: string | null;
  chain: Array<{ planId: string; planName: string; nightlyMinor: number }>;
};

function planId(plan: RatePlanDocument): string {
  return plan._id.toString();
}

function independentAmount(plan: RatePlanDocument, target: AccommodationTarget): number | null {
  if (target.kind === "entire_villa") {
    return plan.villaIndependentNightlyMinor;
  }
  const match = plan.independentRates.find((rate) => rate.roomTypeId.toString() === target.roomTypeId);
  return match ? match.amountMinor : null;
}

export function resolveRoomBaseMinor(room: RoomBaseSource): number {
  if (typeof room.basePriceMinor === "number" && Number.isInteger(room.basePriceMinor) && room.basePriceMinor > 0) {
    return assertPositiveNightlyMinor(room.basePriceMinor, `${room.name} base price`);
  }
  const converted = legacyPriceToMinor(room.pricePerNight, room.currency);
  return assertPositiveNightlyMinor(converted.amountMinor, `${room.name} base price`);
}

export function resolveVillaBaseMinor(villa: VillaBaseSource, planCurrency: SupportedCurrency): number {
  if (villa.basePriceMinor == null) {
    throw new DomainError(
      "INCOMPLETE_VILLA_CONFIGURATION",
      "The entire villa does not have an explicitly configured nightly base rate."
    );
  }
  if (villa.currency && villa.currency !== planCurrency) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `Villa base currency ${villa.currency} does not match the rate plan currency ${planCurrency}.`
    );
  }
  return assertPositiveNightlyMinor(villa.basePriceMinor, "Villa base price");
}

function resolveOwnNightly(
  plan: RatePlanDocument,
  target: AccommodationTarget,
  room: RoomBaseSource | null,
  villa: VillaBaseSource | null,
  parentNightly: number | null
): { nightlyMinor: number; parentNightlyMinor: number | null; adjustmentLabel: string | null } {
  if (plan.pricingMode === "room_base") {
    if (target.kind === "entire_villa") {
      if (!villa) {
        throw new DomainError("INCOMPLETE_VILLA_CONFIGURATION", "Entire villa configuration was not found.");
      }
      return {
        nightlyMinor: resolveVillaBaseMinor(villa, plan.currency),
        parentNightlyMinor: null,
        adjustmentLabel: "Uses configured villa base rate",
      };
    }
    if (!room) {
      throw new DomainError("MISSING_ROOM_TYPE", "The selected room type was not found.");
    }
    return {
      nightlyMinor: resolveRoomBaseMinor(room),
      parentNightlyMinor: null,
      adjustmentLabel: "Uses room type base price",
    };
  }

  if (plan.pricingMode === "independent") {
    const amount = independentAmount(plan, target);
    if (amount == null) {
      throw new DomainError(
        "VALIDATION_ERROR",
        target.kind === "entire_villa"
          ? "This plan does not have an independent villa nightly price."
          : "This plan does not have an independent nightly price for the selected room type."
      );
    }
    return {
      nightlyMinor: assertPositiveNightlyMinor(amount, "Independent nightly price"),
      parentNightlyMinor: null,
      adjustmentLabel: "Independent nightly price",
    };
  }

  if (parentNightly == null) {
    throw new DomainError("VALIDATION_ERROR", "Derived pricing requires a resolved parent nightly rate.");
  }

  if (plan.pricingMode === "derived_percent") {
    if (!plan.adjustmentDirection || plan.adjustmentPercentBps == null) {
      throw new DomainError("INVALID_ADJUSTMENT", "Percentage adjustments require a direction and value.");
    }
    const nightlyMinor = applyPercentAdjustment(parentNightly, plan.adjustmentPercentBps, plan.adjustmentDirection);
    const pct = plan.adjustmentPercentBps / 100;
    return {
      nightlyMinor,
      parentNightlyMinor: parentNightly,
      adjustmentLabel: `${plan.adjustmentDirection === "decrease" ? "Decrease" : "Increase"} ${pct}%`,
    };
  }

  if (!plan.adjustmentDirection || plan.adjustmentAmountMinor == null) {
    throw new DomainError("INVALID_ADJUSTMENT", "Fixed adjustments require a direction and amount.");
  }
  const nightlyMinor = applyFixedAdjustment(
    parentNightly,
    plan.adjustmentAmountMinor,
    plan.adjustmentDirection,
    plan.currency,
    plan.currency
  );
  return {
    nightlyMinor,
    parentNightlyMinor: parentNightly,
    adjustmentLabel: `${plan.adjustmentDirection === "decrease" ? "Decrease" : "Increase"} fixed amount`,
  };
}

export function resolveNightlyRate(input: {
  plan: RatePlanDocument;
  plansById: Map<string, RatePlanDocument>;
  target: AccommodationTarget;
  room: RoomBaseSource | null;
  villa: VillaBaseSource | null;
}): NightlyResolution {
  const nodes = new Map<string, RatePlanGraphNode>();
  for (const plan of input.plansById.values()) {
    nodes.set(planId(plan), {
      id: planId(plan),
      publicName: plan.publicName,
      lifecycleStatus: plan.lifecycleStatus,
      parentRatePlanId: plan.parentRatePlanId ? plan.parentRatePlanId.toString() : null,
      currency: plan.currency,
      applicableRoomTypeIds: plan.applicableRoomTypeIds.map((id) => id.toString()),
      appliesToEntireVilla: plan.appliesToEntireVilla,
      villaConfigurationId: plan.villaConfigurationId ? plan.villaConfigurationId.toString() : null,
      pricingMode: plan.pricingMode,
    });
  }

  const walked = walkAncestors(planId(input.plan), nodes);
  if (walked.cycle) {
    throw new DomainError("CIRCULAR_DEPENDENCY", "Circular rate-plan dependency detected during price resolution.");
  }
  if (walked.missingParentId) {
    throw new DomainError("NOT_FOUND", "A parent rate plan in the pricing chain is missing.");
  }

  const chainFromRoot = [...walked.chain].reverse();
  const resolved: NightlyResolution["chain"] = [];
  let parentNightly: number | null = null;
  let last: ReturnType<typeof resolveOwnNightly> | null = null;

  for (const node of chainFromRoot) {
    const plan = input.plansById.get(node.id);
    if (!plan) {
      throw new DomainError("NOT_FOUND", "A rate plan in the pricing chain is missing.");
    }
    if (plan.lifecycleStatus === "archived") {
      throw new DomainError("PARENT_ARCHIVED", `Rate plan "${plan.publicName}" is archived.`);
    }
    last = resolveOwnNightly(plan, input.target, input.room, input.villa, parentNightly);
    parentNightly = last.nightlyMinor;
    resolved.push({ planId: node.id, planName: plan.publicName, nightlyMinor: last.nightlyMinor });
  }

  if (!last) {
    throw new DomainError("VALIDATION_ERROR", "Unable to resolve a nightly rate.");
  }

  return {
    nightlyMinor: last.nightlyMinor,
    currency: input.plan.currency,
    source: input.plan.pricingMode,
    parentNightlyMinor: last.parentNightlyMinor,
    adjustmentLabel: last.adjustmentLabel,
    chain: resolved,
  };
}

export function planAppliesToTarget(plan: RatePlanDocument, target: AccommodationTarget): boolean {
  if (target.kind === "entire_villa") {
    if (!plan.appliesToEntireVilla) return false;
    if (plan.villaConfigurationId && plan.villaConfigurationId.toString() !== target.villaConfigurationId) {
      return false;
    }
    return true;
  }
  return plan.applicableRoomTypeIds.some((id) => id.toString() === target.roomTypeId);
}

export function isDerivedPlan(plan: RatePlanDocument): boolean {
  return isDerivedMode(plan.pricingMode);
}
