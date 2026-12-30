import type {
  BookingRestrictions,
  CancellationPolicy,
  MealPlanConfig,
  PaymentPolicy,
} from "@/lib/domain/rate-plans/types";

export function defaultMealPlan(): MealPlanConfig {
  return {
    arrangement: "room_only",
    displayName: "Room only",
    includedMeals: [],
    guestDescription: "",
    internalNotes: "",
    includedInNightlyRate: true,
    supplement: {
      enabled: false,
      amountMinor: null,
      currency: null,
      chargeBasis: null,
    },
  };
}

export function defaultCancellationPolicy(): CancellationPolicy {
  return {
    type: "custom",
    windows: [],
    noShow: {
      penaltyType: "none",
      percentBps: null,
      amountMinor: null,
      currency: null,
    },
    cutoffTime: null,
    guestSummary: "",
  };
}

export function defaultPaymentPolicy(): PaymentPolicy {
  return {
    eligibleMethods: ["pay_at_property", "bank_transfer"],
    prepayment: "none",
    depositPercentBps: null,
    depositAmountMinor: null,
    depositCurrency: null,
    depositDueDaysBeforeArrival: null,
    instructionsSummary: "",
  };
}

export function defaultRestrictions(): BookingRestrictions {
  return {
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
  };
}
