import type { RatePlanDocument } from "@/lib/domain/rate-plans/types";
import { isDerivedMode } from "@/lib/domain/rate-plans/dependencies";
import { validateCancellationPolicy } from "@/lib/domain/rate-plans/cancellation";
import { validatePaymentPolicy } from "@/lib/domain/rate-plans/payment";
import { validateRestrictionConfig } from "@/lib/domain/rate-plans/restrictions";

export type ReadinessIssue = { field: string; message: string };

export function evaluateActivationReadiness(
  plan: RatePlanDocument,
  options: { globalMaxStayNights: number; checkInTime?: string | null }
): ReadinessIssue[] {
  const issues: ReadinessIssue[] = [];

  if (!plan.publicName.trim()) issues.push({ field: "publicName", message: "Public rate plan name is required." });
  if (!plan.internalName.trim()) issues.push({ field: "internalName", message: "Internal management name is required." });
  if (!plan.code.trim()) issues.push({ field: "code", message: "Internal code is required." });

  if (!plan.applicableRoomTypeIds.length && !plan.appliesToEntireVilla) {
    issues.push({ field: "accommodation", message: "Select at least one room type or the entire villa." });
  }

  if (plan.pricingMode === "independent") {
    for (const roomId of plan.applicableRoomTypeIds) {
      const rate = plan.independentRates.find((item) => item.roomTypeId.toString() === roomId.toString());
      if (!rate || rate.amountMinor <= 0) {
        issues.push({
          field: "independentRates",
          message: "Independent pricing requires a nightly amount for every selected room type.",
        });
        break;
      }
    }
    if (plan.appliesToEntireVilla && (plan.villaIndependentNightlyMinor == null || plan.villaIndependentNightlyMinor <= 0)) {
      issues.push({
        field: "villaIndependentNightlyMinor",
        message: "Independent villa pricing requires an explicit villa nightly amount.",
      });
    }
  }

  if (isDerivedMode(plan.pricingMode) && !plan.parentRatePlanId) {
    issues.push({ field: "parentRatePlanId", message: "Derived plans require a parent rate plan." });
  }
  if (plan.pricingMode === "derived_percent" && (!plan.adjustmentDirection || !plan.adjustmentPercentBps)) {
    issues.push({ field: "adjustmentPercentBps", message: "Percentage adjustments require a direction and value." });
  }
  if (plan.pricingMode === "derived_fixed" && (!plan.adjustmentDirection || !plan.adjustmentAmountMinor)) {
    issues.push({ field: "adjustmentAmountMinor", message: "Fixed adjustments require a direction and amount." });
  }

  if (!plan.mealPlan.arrangement) {
    issues.push({ field: "mealPlan", message: "Meal arrangement is required." });
  }

  issues.push(
    ...validateCancellationPolicy(plan.cancellationPolicy, plan.currency, {
      checkInTime: options.checkInTime,
    }).map((issue) => ({ field: issue.field, message: issue.message }))
  );
  issues.push(
    ...validatePaymentPolicy(plan.paymentPolicy, plan.currency).map((issue) => ({
      field: issue.field,
      message: issue.message,
    }))
  );
  issues.push(
    ...validateRestrictionConfig(plan.restrictions, options.globalMaxStayNights).map((issue) => ({
      field: issue.field,
      message: issue.message,
    }))
  );

  return issues;
}
