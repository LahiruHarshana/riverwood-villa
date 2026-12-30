import { DomainError } from "@/lib/domain/errors";
import type { BulkOperation } from "@/lib/domain/calendar/types";
import {
  applyFixedAdjustment,
  applyPercentAdjustment,
  assertPositiveNightlyMinor,
} from "@/lib/domain/rate-plans/money";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import { weekdayForDateKey } from "@/lib/domain/dynamic-pricing/dates";

export const BULK_BASE_POLICY =
  "Percentage and fixed bulk adjustments calculate from the effective nightly rate snapshot captured at preview time.";

export function applyBulkOperation(input: {
  operation: BulkOperation;
  currentEffectiveMinor: number;
  amountMinor?: number | null;
  percentBps?: number | null;
  currency: SupportedCurrency;
  fallbackWithoutOverrideMinor: number;
}): number {
  if (input.operation === "remove_overrides") {
    return assertPositiveNightlyMinor(input.fallbackWithoutOverrideMinor, "Rate after override removal");
  }
  if (input.operation === "set_fixed") {
    if (input.amountMinor == null) throw new DomainError("VALIDATION_ERROR", "Fixed nightly amount is required.");
    return assertPositiveNightlyMinor(input.amountMinor, "Fixed nightly amount");
  }
  if (input.operation === "increase_percent" || input.operation === "decrease_percent") {
    if (input.percentBps == null) throw new DomainError("VALIDATION_ERROR", "Percentage is required.");
    return applyPercentAdjustment(
      input.currentEffectiveMinor,
      input.percentBps,
      input.operation === "increase_percent" ? "increase" : "decrease"
    );
  }
  if (input.amountMinor == null) throw new DomainError("VALIDATION_ERROR", "Fixed adjustment amount is required.");
  return applyFixedAdjustment(
    input.currentEffectiveMinor,
    input.amountMinor,
    input.operation === "increase_amount" ? "increase" : "decrease",
    input.currency,
    input.currency
  );
}

export function weekdayAllowed(dateKey: string, weekdays: number[] | null | undefined, timeZone: string): boolean {
  if (!weekdays?.length) return true;
  return weekdays.includes(weekdayForDateKey(dateKey, timeZone));
}

export function sourceLabel(source: string): string {
  switch (source) {
    case "daily_override":
      return "Daily override";
    case "seasonal_rate":
      return "Seasonal";
    case "weekend_adjustment":
      return "Weekend";
    case "rate_plan":
      return "Rate plan";
    case "room_base":
      return "Base rate";
    case "admin_quote_override":
      return "Admin quote";
    default:
      return source;
  }
}
