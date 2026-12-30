import type { MealArrangement, MealKind, MealPlanConfig } from "@/lib/domain/rate-plans/types";
import { MEAL_ARRANGEMENT_LABELS } from "@/lib/domain/rate-plans/types";

export function mealsForArrangement(arrangement: MealArrangement): MealKind[] {
  switch (arrangement) {
    case "breakfast":
      return ["breakfast"];
    case "lunch":
      return ["lunch"];
    case "dinner":
      return ["dinner"];
    case "half_board":
      return ["breakfast", "dinner"];
    case "full_board":
    case "all_inclusive":
      return ["breakfast", "lunch", "dinner"];
    case "custom":
      return [];
    default:
      return [];
  }
}

export function mealPlanLabel(plan: MealPlanConfig): string {
  return plan.displayName.trim() || MEAL_ARRANGEMENT_LABELS[plan.arrangement];
}

/**
 * Meal supplements are never added on top of a nightly rate that already includes
 * the meal adjustment. Future per-person charges remain disabled until configured.
 */
export function mealSupplementMinor(plan: MealPlanConfig): number {
  if (plan.includedInNightlyRate) return 0;
  if (!plan.supplement.enabled) return 0;
  return 0;
}
