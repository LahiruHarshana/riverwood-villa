import { minorToMajor } from "@/lib/domain/money/money";
import type { RatePlanDocument, RatePlanEventDocument } from "@/lib/domain/rate-plans/types";
import { LIFECYCLE_LABELS, MEAL_ARRANGEMENT_LABELS, PRICING_MODE_LABELS } from "@/lib/domain/rate-plans/types";
import { mealPlanLabel } from "@/lib/domain/rate-plans/meals";

export type AdminRatePlanDto = ReturnType<typeof serializeAdminRatePlan>;

export function serializeAdminRatePlan(plan: RatePlanDocument) {
  return {
    id: plan._id.toString(),
    code: plan.code,
    normalizedCode: plan.normalizedCode,
    publicName: plan.publicName,
    internalName: plan.internalName,
    publicDescription: plan.publicDescription,
    internalNotes: plan.internalNotes,
    lifecycleStatus: plan.lifecycleStatus,
    lifecycleLabel: LIFECYCLE_LABELS[plan.lifecycleStatus],
    publicBookingEnabled: false as const,
    currency: plan.currency,
    pricingMode: plan.pricingMode,
    pricingModeLabel: PRICING_MODE_LABELS[plan.pricingMode],
    applicableRoomTypeIds: plan.applicableRoomTypeIds.map((id) => id.toString()),
    appliesToEntireVilla: plan.appliesToEntireVilla,
    villaConfigurationId: plan.villaConfigurationId ? plan.villaConfigurationId.toString() : null,
    parentRatePlanId: plan.parentRatePlanId ? plan.parentRatePlanId.toString() : null,
    adjustmentDirection: plan.adjustmentDirection,
    adjustmentPercentBps: plan.adjustmentPercentBps,
    adjustmentPercent: plan.adjustmentPercentBps != null ? plan.adjustmentPercentBps / 100 : null,
    adjustmentAmountMinor: plan.adjustmentAmountMinor,
    adjustmentAmountMajor: plan.adjustmentAmountMinor != null ? minorToMajor(plan.adjustmentAmountMinor) : null,
    independentRates: plan.independentRates.map((rate) => ({
      roomTypeId: rate.roomTypeId.toString(),
      amountMinor: rate.amountMinor,
      amountMajor: minorToMajor(rate.amountMinor),
    })),
    villaIndependentNightlyMinor: plan.villaIndependentNightlyMinor,
    villaIndependentNightlyMajor:
      plan.villaIndependentNightlyMinor != null ? minorToMajor(plan.villaIndependentNightlyMinor) : null,
    mealPlan: {
      ...plan.mealPlan,
      label: mealPlanLabel(plan.mealPlan),
      arrangementLabel: MEAL_ARRANGEMENT_LABELS[plan.mealPlan.arrangement],
    },
    cancellationPolicy: plan.cancellationPolicy,
    paymentPolicy: plan.paymentPolicy,
    restrictions: plan.restrictions,
    includedServices: plan.includedServices,
    displayOrder: plan.displayOrder,
    version: plan.version,
    needsAttention: plan.needsAttention,
    attentionReasons: plan.attentionReasons,
    createdBy: plan.createdBy,
    updatedBy: plan.updatedBy,
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
    archivedAt: plan.archivedAt ? plan.archivedAt.toISOString() : null,
    archivedBy: plan.archivedBy,
    schemaVersion: plan.schemaVersion,
  };
}

/** Public APIs must never receive internal notes or operational metadata. */
export function serializePublicRatePlan(plan: RatePlanDocument): never {
  throw new Error(`Rate plans are not exposed on public APIs in Phase 07A (${plan._id.toString()}).`);
}

export function serializeRatePlanEvent(event: RatePlanEventDocument) {
  return {
    id: event._id.toString(),
    ratePlanId: event.ratePlanId.toString(),
    action: event.action,
    actorUid: event.actorUid,
    summary: event.summary,
    beforeVersion: event.beforeVersion,
    afterVersion: event.afterVersion,
    createdAt: event.createdAt.toISOString(),
  };
}

export function formatAdjustmentLabel(plan: RatePlanDocument): string {
  if (plan.pricingMode === "room_base") return "Room base";
  if (plan.pricingMode === "independent") return "Independent";
  const direction = plan.adjustmentDirection === "decrease" ? "Decrease" : "Increase";
  if (plan.pricingMode === "derived_percent" && plan.adjustmentPercentBps != null) {
    return `${direction} ${plan.adjustmentPercentBps / 100}%`;
  }
  if (plan.pricingMode === "derived_fixed" && plan.adjustmentAmountMinor != null) {
    return `${direction} ${plan.currency} ${minorToMajor(plan.adjustmentAmountMinor).toFixed(2)}`;
  }
  return "Derived";
}
