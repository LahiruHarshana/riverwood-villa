import { z } from "zod";

export const ratePlanFormSchema = z.object({
  publicName: z.string().max(120),
  internalName: z.string().max(120),
  code: z.string().max(40),
  publicDescription: z.string().max(2000),
  internalNotes: z.string().max(4000),
  currency: z.enum(["USD", "LKR"]),
  pricingMode: z.enum(["room_base", "independent", "derived_percent", "derived_fixed"]),
  applicableRoomTypeIds: z.array(z.string()),
  appliesToEntireVilla: z.boolean(),
  villaConfigurationId: z.string().nullable(),
  parentRatePlanId: z.string().nullable(),
  adjustmentDirection: z.enum(["increase", "decrease"]).nullable(),
  adjustmentPercent: z.string(),
  adjustmentAmountMajor: z.string(),
  independentRateMajors: z.record(z.string(), z.string()),
  villaIndependentNightlyMajor: z.string(),
  mealArrangement: z.enum([
    "room_only",
    "breakfast",
    "lunch",
    "dinner",
    "half_board",
    "full_board",
    "all_inclusive",
    "custom",
  ]),
  mealDisplayName: z.string(),
  includedMeals: z.array(z.enum(["breakfast", "lunch", "dinner"])),
  mealGuestDescription: z.string(),
  mealInternalNotes: z.string(),
  mealIncludedInNightlyRate: z.boolean(),
  includedServicesText: z.string(),
  cancellationType: z.enum(["free", "non_refundable", "partially_refundable", "custom"]),
  cancellationDays: z.string(),
  cancellationPenaltyType: z.enum(["none", "percent", "first_night", "fixed_amount", "full_stay"]),
  cancellationPercent: z.string(),
  cancellationAmountMajor: z.string(),
  noShowPenaltyType: z.enum(["none", "percent", "first_night", "fixed_amount", "full_stay"]),
  cutoffTime: z.string(),
  guestSummary: z.string(),
  payAtProperty: z.boolean(),
  bankTransfer: z.boolean(),
  prepayment: z.enum(["none", "percent_deposit", "fixed_deposit", "full"]),
  depositPercent: z.string(),
  depositAmountMajor: z.string(),
  depositDueDays: z.string(),
  paymentInstructions: z.string(),
  minNights: z.string(),
  maxNights: z.string(),
  minAdvanceDays: z.string(),
  maxAdvanceDays: z.string(),
  arrivalWeekdays: z.array(z.number()),
  departureWeekdays: z.array(z.number()),
  saleStartDate: z.string(),
  saleEndDate: z.string(),
  stayStartDate: z.string(),
  stayEndDate: z.string(),
});

export type RatePlanFormValues = z.infer<typeof ratePlanFormSchema>;

export const EMPTY_RATE_PLAN_FORM: RatePlanFormValues = {
  publicName: "",
  internalName: "",
  code: "",
  publicDescription: "",
  internalNotes: "",
  currency: "USD",
  pricingMode: "room_base",
  applicableRoomTypeIds: [],
  appliesToEntireVilla: false,
  villaConfigurationId: null,
  parentRatePlanId: null,
  adjustmentDirection: null,
  adjustmentPercent: "",
  adjustmentAmountMajor: "",
  independentRateMajors: {},
  villaIndependentNightlyMajor: "",
  mealArrangement: "room_only",
  mealDisplayName: "Room only",
  includedMeals: [],
  mealGuestDescription: "",
  mealInternalNotes: "",
  mealIncludedInNightlyRate: true,
  includedServicesText: "",
  cancellationType: "custom",
  cancellationDays: "",
  cancellationPenaltyType: "none",
  cancellationPercent: "",
  cancellationAmountMajor: "",
  noShowPenaltyType: "none",
  cutoffTime: "",
  guestSummary: "",
  payAtProperty: true,
  bankTransfer: true,
  prepayment: "none",
  depositPercent: "",
  depositAmountMajor: "",
  depositDueDays: "",
  paymentInstructions: "",
  minNights: "",
  maxNights: "",
  minAdvanceDays: "",
  maxAdvanceDays: "",
  arrivalWeekdays: [0, 1, 2, 3, 4, 5, 6],
  departureWeekdays: [0, 1, 2, 3, 4, 5, 6],
  saleStartDate: "",
  saleEndDate: "",
  stayStartDate: "",
  stayEndDate: "",
};

function numOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formValuesToPayload(values: RatePlanFormValues, version?: number) {
  const methods = [
    values.payAtProperty ? "pay_at_property" : null,
    values.bankTransfer ? "bank_transfer" : null,
  ].filter(Boolean);
  const windows =
    values.cancellationDays.trim() === ""
      ? []
      : [
          {
            daysBeforeArrival: Number(values.cancellationDays),
            penaltyType: values.cancellationPenaltyType,
            percentBps: values.cancellationPercent ? Math.round(Number(values.cancellationPercent) * 100) : null,
            amountMinor: values.cancellationAmountMajor ? Math.round(Number(values.cancellationAmountMajor) * 100) : null,
            currency: values.cancellationAmountMajor ? values.currency : null,
          },
        ];

  return {
    publicName: values.publicName,
    internalName: values.internalName || values.publicName,
    code: values.code,
    publicDescription: values.publicDescription,
    internalNotes: values.internalNotes,
    currency: values.currency,
    pricingMode: values.pricingMode,
    applicableRoomTypeIds: values.applicableRoomTypeIds,
    appliesToEntireVilla: values.appliesToEntireVilla,
    villaConfigurationId: values.villaConfigurationId,
    parentRatePlanId: values.parentRatePlanId,
    adjustmentDirection: values.adjustmentDirection,
    adjustmentPercent: numOrNull(values.adjustmentPercent),
    adjustmentAmountMajor: numOrNull(values.adjustmentAmountMajor),
    independentRates: values.applicableRoomTypeIds.map((roomTypeId) => ({
      roomTypeId,
      amountMajor: numOrNull(values.independentRateMajors[roomTypeId] || "") ?? undefined,
      amountMinor: values.independentRateMajors[roomTypeId]
        ? Math.round(Number(values.independentRateMajors[roomTypeId]) * 100)
        : undefined,
    })),
    villaIndependentNightlyMajor: numOrNull(values.villaIndependentNightlyMajor),
    mealPlan: {
      arrangement: values.mealArrangement,
      displayName: values.mealDisplayName,
      includedMeals: values.includedMeals,
      guestDescription: values.mealGuestDescription,
      internalNotes: values.mealInternalNotes,
      includedInNightlyRate: values.mealIncludedInNightlyRate,
      supplement: { enabled: false, amountMinor: null, currency: null, chargeBasis: null },
    },
    cancellationPolicy: {
      type: values.cancellationType,
      windows,
      noShow: {
        penaltyType: values.noShowPenaltyType,
        percentBps: null,
        amountMinor: null,
        currency: null,
      },
      cutoffTime: values.cutoffTime || null,
      guestSummary: values.guestSummary,
    },
    paymentPolicy: {
      eligibleMethods: methods,
      prepayment: values.prepayment,
      depositPercentBps: values.depositPercent ? Math.round(Number(values.depositPercent) * 100) : null,
      depositAmountMinor: values.depositAmountMajor ? Math.round(Number(values.depositAmountMajor) * 100) : null,
      depositCurrency: values.depositAmountMajor ? values.currency : null,
      depositDueDaysBeforeArrival: numOrNull(values.depositDueDays),
      instructionsSummary: values.paymentInstructions,
    },
    restrictions: {
      minNights: numOrNull(values.minNights),
      maxNights: numOrNull(values.maxNights),
      minAdvanceDays: numOrNull(values.minAdvanceDays),
      maxAdvanceDays: numOrNull(values.maxAdvanceDays),
      arrivalWeekdays: values.arrivalWeekdays.length === 7 ? null : values.arrivalWeekdays,
      departureWeekdays: values.departureWeekdays.length === 7 ? null : values.departureWeekdays,
      saleStartDate: values.saleStartDate || null,
      saleEndDate: values.saleEndDate || null,
      stayStartDate: values.stayStartDate || null,
      stayEndDate: values.stayEndDate || null,
    },
    includedServices: values.includedServicesText
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean),
    version,
  };
}

export function planToFormValues(plan: Record<string, unknown>): RatePlanFormValues {
  const meal = (plan.mealPlan || {}) as Record<string, unknown>;
  const cancel = (plan.cancellationPolicy || {}) as Record<string, unknown>;
  const payment = (plan.paymentPolicy || {}) as Record<string, unknown>;
  const restrictions = (plan.restrictions || {}) as Record<string, unknown>;
  const windows = Array.isArray(cancel.windows) ? (cancel.windows as Array<Record<string, unknown>>) : [];
  const firstWindow = windows[0];
  const methods = Array.isArray(payment.eligibleMethods) ? (payment.eligibleMethods as string[]) : [];
  const independentRates = Array.isArray(plan.independentRates)
    ? (plan.independentRates as Array<{ roomTypeId: string; amountMajor: number }>)
    : [];
  const majors: Record<string, string> = {};
  for (const rate of independentRates) majors[rate.roomTypeId] = String(rate.amountMajor ?? "");

  return {
    ...EMPTY_RATE_PLAN_FORM,
    publicName: String(plan.publicName || ""),
    internalName: String(plan.internalName || ""),
    code: String(plan.code || ""),
    publicDescription: String(plan.publicDescription || ""),
    internalNotes: String(plan.internalNotes || ""),
    currency: (plan.currency as "USD" | "LKR") || "USD",
    pricingMode: (plan.pricingMode as RatePlanFormValues["pricingMode"]) || "room_base",
    applicableRoomTypeIds: Array.isArray(plan.applicableRoomTypeIds) ? (plan.applicableRoomTypeIds as string[]) : [],
    appliesToEntireVilla: Boolean(plan.appliesToEntireVilla),
    villaConfigurationId: (plan.villaConfigurationId as string) || null,
    parentRatePlanId: (plan.parentRatePlanId as string) || null,
    adjustmentDirection: (plan.adjustmentDirection as "increase" | "decrease" | null) || null,
    adjustmentPercent: plan.adjustmentPercent != null ? String(plan.adjustmentPercent) : "",
    adjustmentAmountMajor: plan.adjustmentAmountMajor != null ? String(plan.adjustmentAmountMajor) : "",
    independentRateMajors: majors,
    villaIndependentNightlyMajor:
      plan.villaIndependentNightlyMajor != null ? String(plan.villaIndependentNightlyMajor) : "",
    mealArrangement: (meal.arrangement as RatePlanFormValues["mealArrangement"]) || "room_only",
    mealDisplayName: String(meal.displayName || ""),
    includedMeals: Array.isArray(meal.includedMeals) ? (meal.includedMeals as RatePlanFormValues["includedMeals"]) : [],
    mealGuestDescription: String(meal.guestDescription || ""),
    mealInternalNotes: String(meal.internalNotes || ""),
    mealIncludedInNightlyRate: meal.includedInNightlyRate !== false,
    includedServicesText: Array.isArray(plan.includedServices) ? (plan.includedServices as string[]).join("\n") : "",
    cancellationType: (cancel.type as RatePlanFormValues["cancellationType"]) || "custom",
    cancellationDays: firstWindow?.daysBeforeArrival != null ? String(firstWindow.daysBeforeArrival) : "",
    cancellationPenaltyType: (firstWindow?.penaltyType as RatePlanFormValues["cancellationPenaltyType"]) || "none",
    cancellationPercent: firstWindow?.percentBps != null ? String(Number(firstWindow.percentBps) / 100) : "",
    cancellationAmountMajor: firstWindow?.amountMinor != null ? String(Number(firstWindow.amountMinor) / 100) : "",
    noShowPenaltyType: ((cancel.noShow as { penaltyType?: string } | undefined)?.penaltyType as RatePlanFormValues["noShowPenaltyType"]) || "none",
    cutoffTime: String(cancel.cutoffTime || ""),
    guestSummary: String(cancel.guestSummary || ""),
    payAtProperty: methods.includes("pay_at_property") || methods.length === 0,
    bankTransfer: methods.includes("bank_transfer") || methods.length === 0,
    prepayment: (payment.prepayment as RatePlanFormValues["prepayment"]) || "none",
    depositPercent: payment.depositPercentBps != null ? String(Number(payment.depositPercentBps) / 100) : "",
    depositAmountMajor: payment.depositAmountMinor != null ? String(Number(payment.depositAmountMinor) / 100) : "",
    depositDueDays: payment.depositDueDaysBeforeArrival != null ? String(payment.depositDueDaysBeforeArrival) : "",
    paymentInstructions: String(payment.instructionsSummary || ""),
    minNights: restrictions.minNights != null ? String(restrictions.minNights) : "",
    maxNights: restrictions.maxNights != null ? String(restrictions.maxNights) : "",
    minAdvanceDays: restrictions.minAdvanceDays != null ? String(restrictions.minAdvanceDays) : "",
    maxAdvanceDays: restrictions.maxAdvanceDays != null ? String(restrictions.maxAdvanceDays) : "",
    arrivalWeekdays: Array.isArray(restrictions.arrivalWeekdays) ? (restrictions.arrivalWeekdays as number[]) : [0, 1, 2, 3, 4, 5, 6],
    departureWeekdays: Array.isArray(restrictions.departureWeekdays)
      ? (restrictions.departureWeekdays as number[])
      : [0, 1, 2, 3, 4, 5, 6],
    saleStartDate: String(restrictions.saleStartDate || ""),
    saleEndDate: String(restrictions.saleEndDate || ""),
    stayStartDate: String(restrictions.stayStartDate || ""),
    stayEndDate: String(restrictions.stayEndDate || ""),
  };
}
