import { DomainError } from "@/lib/domain/errors";
import { assertSafeMinor } from "@/lib/domain/rate-plans/money";
import type { OccupancyRuleDocument } from "@/lib/domain/dynamic-pricing/types";
import type { MealPlanConfig } from "@/lib/domain/rate-plans/types";

export type OccupancyInput = {
  guests: number;
  adults?: number | null;
  children?: number | null;
  infants?: number | null;
  childAges?: number[] | null;
  infantAges?: number[] | null;
  maxGuests: number | null;
  nights: number;
  mealPlan: MealPlanConfig;
  settingsChildAgeMax: number | null;
  settingsInfantAgeMax: number | null;
};

export type OccupancyChargeResult = {
  extraAdults: number;
  extraChildren: number;
  extraInfants: number;
  perNightMinor: number;
  perStayMinor: number;
  stayTotalMinor: number;
  skippedMealCharge: boolean;
  explanation: string[];
};

export function resolveGuestBreakdown(input: OccupancyInput): {
  adults: number;
  children: number;
  infants: number;
} {
  const children = input.children ?? 0;
  const infants = input.infants ?? 0;
  const adults = input.adults ?? Math.max(0, input.guests - children - infants);
  if (adults < 0 || children < 0 || infants < 0) {
    throw new DomainError("VALIDATION_ERROR", "Guest counts cannot be negative.");
  }
  if (input.adults != null || input.children != null || input.infants != null) {
    const summed = adults + children + infants;
    if (summed !== input.guests) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `Guest count ${input.guests} does not match adults ${adults} + children ${children} + infants ${infants}.`
      );
    }
  }
  if (input.guests < 1) {
    throw new DomainError("VALIDATION_ERROR", "At least one guest is required.");
  }
  if (input.maxGuests != null && input.guests > input.maxGuests) {
    throw new DomainError("VALIDATION_ERROR", `Guest count exceeds the configured capacity of ${input.maxGuests}.`);
  }
  return { adults, children, infants };
}

function requireAges(kind: "child" | "infant", count: number, ages: number[] | null | undefined, maxAge: number | null) {
  if (count <= 0) return;
  if (maxAge == null) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `${kind === "child" ? "Child" : "Infant"} age policy is not configured. Ages are required before ${kind} charges can be calculated.`
    );
  }
  if (!ages || ages.length !== count) {
    throw new DomainError("VALIDATION_ERROR", `Provide an age for each ${kind}.`);
  }
  for (const age of ages) {
    if (!Number.isInteger(age) || age < 0) {
      throw new DomainError("VALIDATION_ERROR", `${kind} ages must be whole numbers.`);
    }
    if (age > maxAge) {
      throw new DomainError("VALIDATION_ERROR", `${kind} age ${age} exceeds the configured maximum of ${maxAge}.`);
    }
  }
}

export function calculateOccupancyCharges(
  rule: OccupancyRuleDocument | null,
  input: OccupancyInput
): OccupancyChargeResult {
  const guests = resolveGuestBreakdown(input);
  const explanation: string[] = [];

  if (!rule || rule.lifecycleStatus !== "active") {
    if (guests.children > 0 && input.settingsChildAgeMax == null && rule?.childAgeMax == null) {
      // No occupancy rule: children are allowed up to capacity without invented charges.
    }
    return {
      extraAdults: 0,
      extraChildren: 0,
      extraInfants: 0,
      perNightMinor: 0,
      perStayMinor: 0,
      stayTotalMinor: 0,
      skippedMealCharge: false,
      explanation: ["No active occupancy rule is configured. Occupancy extras are not charged."],
    };
  }

  const childAgeMax = rule.childAgeMax ?? input.settingsChildAgeMax;
  const infantAgeMax = rule.infantAgeMax ?? input.settingsInfantAgeMax;

  if (guests.children > 0) {
    requireAges("child", guests.children, input.childAges, childAgeMax);
  }
  if (guests.infants > 0) {
    if (rule.extraInfantAmountMinor == null) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Infant occupancy rules are not configured. Infant charges are applied only when explicitly set."
      );
    }
    requireAges("infant", guests.infants, input.infantAges, infantAgeMax);
  }

  const extraGuests = Math.max(0, input.guests - rule.includedGuests);
  const extraInfants = guests.infants;
  const remainingAfterInfants = Math.max(0, extraGuests - extraInfants);
  const extraChildren = Math.min(guests.children, remainingAfterInfants);
  const extraAdults = Math.max(0, remainingAfterInfants - extraChildren);

  if (extraChildren > 0 && rule.extraChildAmountMinor == null) {
    throw new DomainError("VALIDATION_ERROR", "Additional child charges are not configured for this occupancy rule.");
  }

  let perUnit =
    extraAdults * rule.extraAdultAmountMinor +
    extraChildren * (rule.extraChildAmountMinor || 0) +
    extraInfants * (rule.extraInfantAmountMinor || 0);

  let skippedMealCharge = false;
  if (rule.mealOccupancyChargeMinor && rule.mealOccupancyChargeMinor > 0) {
    if (input.mealPlan.includedInNightlyRate || input.mealPlan.supplement.enabled) {
      skippedMealCharge = true;
      explanation.push("Meal occupancy extras were not added because meals are already included or supplemented on the rate plan.");
    } else {
      perUnit += extraGuests * rule.mealOccupancyChargeMinor;
    }
  }

  assertSafeMinor(perUnit, "Occupancy extras");
  if (perUnit < 0) {
    throw new DomainError("INVALID_ADJUSTMENT", "Occupancy extras cannot be negative. Invalid calculations are not clamped to zero.");
  }

  const perNightMinor = rule.chargeBasis === "per_night" ? perUnit : 0;
  const perStayMinor = rule.chargeBasis === "per_stay" ? perUnit : 0;
  const stayTotalMinor = rule.chargeBasis === "per_night" ? perUnit * input.nights : perUnit;
  assertSafeMinor(stayTotalMinor, "Occupancy stay total");

  explanation.push(
    `Included guests ${rule.includedGuests}. Extra adults ${extraAdults}, extra children ${extraChildren}, extra infants ${extraInfants}.`
  );
  explanation.push(
    rule.chargeBasis === "per_night"
      ? `Occupancy extras ${perUnit} minor units per night across ${input.nights} night(s).`
      : `Occupancy extras ${perUnit} minor units for the stay.`
  );

  return {
    extraAdults,
    extraChildren,
    extraInfants,
    perNightMinor,
    perStayMinor,
    stayTotalMinor,
    skippedMealCharge,
    explanation,
  };
}
