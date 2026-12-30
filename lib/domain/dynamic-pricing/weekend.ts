import { weekdayForDateKey } from "@/lib/domain/dynamic-pricing/dates";
import type { WeekendPricingDocument } from "@/lib/domain/dynamic-pricing/types";

export function weekendApplies(rule: WeekendPricingDocument | null, dateKey: string, timeZone: string): boolean {
  if (!rule || !rule.enabled || rule.lifecycleStatus !== "active") return false;
  if (!rule.weekdays.length) return false;
  return rule.weekdays.includes(weekdayForDateKey(dateKey, timeZone));
}

export function weekendSkipReason(input: {
  rule: WeekendPricingDocument | null;
  dateKey: string;
  timeZone: string;
  seasonApplied: boolean;
  overrideApplied: boolean;
}): string | null {
  if (!weekendApplies(input.rule, input.dateKey, input.timeZone) || !input.rule) {
    return "Weekend rule does not apply to this date.";
  }
  if (input.overrideApplied) {
    return "Daily override takes precedence; weekend adjustment is not applied.";
  }
  if (input.rule.stackingPolicy === "skip_when_season" && input.seasonApplied) {
    return "Stacking policy skips weekend adjustment when a seasonal rate applies.";
  }
  if (input.rule.stackingPolicy === "skip_when_override" && input.overrideApplied) {
    return "Stacking policy skips weekend adjustment when a daily override applies.";
  }
  return null;
}
