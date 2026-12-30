import { DomainError } from "@/lib/domain/errors";
import {
  applyFixedAdjustment,
  applyPercentAdjustment,
  assertPositiveNightlyMinor,
  percentOfMinor,
} from "@/lib/domain/rate-plans/money";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import type { AdjustmentDirection, RateAdjustmentType } from "@/lib/domain/dynamic-pricing/types";

export function applyRateAdjustment(input: {
  currentMinor: number;
  adjustmentType: RateAdjustmentType;
  adjustmentDirection: AdjustmentDirection | null;
  amountMinor: number | null;
  percentBps: number | null;
  currency: SupportedCurrency;
  label: string;
}): { amountMinor: number; adjustmentLabel: string } {
  if (input.adjustmentType === "fixed_nightly") {
    if (input.amountMinor == null) {
      throw new DomainError("VALIDATION_ERROR", `${input.label} requires a fixed nightly amount.`);
    }
    return {
      amountMinor: assertPositiveNightlyMinor(input.amountMinor, input.label),
      adjustmentLabel: `${input.label} fixed nightly`,
    };
  }

  if (input.adjustmentType === "percent") {
    if (!input.adjustmentDirection || input.percentBps == null) {
      throw new DomainError("INVALID_ADJUSTMENT", `${input.label} percentage adjustments require a direction and value.`);
    }
    const amountMinor = applyPercentAdjustment(input.currentMinor, input.percentBps, input.adjustmentDirection);
    return {
      amountMinor,
      adjustmentLabel: `${input.label} ${input.adjustmentDirection} ${input.percentBps / 100}%`,
    };
  }

  if (!input.adjustmentDirection || input.amountMinor == null) {
    throw new DomainError("INVALID_ADJUSTMENT", `${input.label} fixed adjustments require a direction and amount.`);
  }
  const amountMinor = applyFixedAdjustment(
    input.currentMinor,
    input.amountMinor,
    input.adjustmentDirection,
    input.currency,
    input.currency
  );
  return {
    amountMinor,
    adjustmentLabel: `${input.label} ${input.adjustmentDirection} fixed amount`,
  };
}

export function describePercent(bps: number): string {
  return `${bps / 100}% (${bps} bps, half-up ${percentOfMinor(10000, bps)} per 100.00)`;
}
