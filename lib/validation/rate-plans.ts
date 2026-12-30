import { z } from "zod";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const currency = z.enum(["USD", "LKR"]);
const weekdayList = z.array(z.number().int().min(0).max(6)).nullable().optional();

export const mealPlanSchema = z.object({
  arrangement: z.enum([
    "room_only",
    "breakfast",
    "lunch",
    "dinner",
    "half_board",
    "full_board",
    "all_inclusive",
    "custom",
  ]),
  displayName: z.string().max(120).default(""),
  includedMeals: z.array(z.enum(["breakfast", "lunch", "dinner"])).default([]),
  guestDescription: z.string().max(2000).default(""),
  internalNotes: z.string().max(4000).default(""),
  includedInNightlyRate: z.boolean().default(true),
  supplement: z
    .object({
      enabled: z.boolean().default(false),
      amountMinor: z.number().int().nullable().default(null),
      currency: currency.nullable().default(null),
      chargeBasis: z.enum(["per_stay", "per_night", "per_person_per_night"]).nullable().default(null),
    })
    .default({ enabled: false, amountMinor: null, currency: null, chargeBasis: null }),
});

export const cancellationPolicySchema = z.object({
  type: z.enum(["free", "non_refundable", "partially_refundable", "custom"]),
  windows: z
    .array(
      z.object({
        daysBeforeArrival: z.number().int(),
        penaltyType: z.enum(["none", "percent", "first_night", "fixed_amount", "full_stay"]),
        percentBps: z.number().int().nullable().default(null),
        amountMinor: z.number().int().nullable().default(null),
        currency: currency.nullable().default(null),
      })
    )
    .default([]),
  noShow: z
    .object({
      penaltyType: z.enum(["none", "percent", "first_night", "fixed_amount", "full_stay"]),
      percentBps: z.number().int().nullable().default(null),
      amountMinor: z.number().int().nullable().default(null),
      currency: currency.nullable().default(null),
    })
    .default({ penaltyType: "none", percentBps: null, amountMinor: null, currency: null }),
  cutoffTime: z.string().nullable().default(null),
  guestSummary: z.string().max(2000).default(""),
});

export const paymentPolicySchema = z.object({
  eligibleMethods: z.array(z.enum(["pay_at_property", "bank_transfer"])).default(["pay_at_property", "bank_transfer"]),
  prepayment: z.enum(["none", "percent_deposit", "fixed_deposit", "full"]).default("none"),
  depositPercentBps: z.number().int().nullable().default(null),
  depositAmountMinor: z.number().int().nullable().default(null),
  depositCurrency: currency.nullable().default(null),
  depositDueDaysBeforeArrival: z.number().int().nullable().default(null),
  instructionsSummary: z.string().max(2000).default(""),
});

export const restrictionsSchema = z.object({
  minNights: z.number().int().nullable().default(null),
  maxNights: z.number().int().nullable().default(null),
  minAdvanceDays: z.number().int().nullable().default(null),
  maxAdvanceDays: z.number().int().nullable().default(null),
  arrivalWeekdays: weekdayList.default(null),
  departureWeekdays: weekdayList.default(null),
  saleStartDate: dateKey.default(null),
  saleEndDate: dateKey.default(null),
  stayStartDate: dateKey.default(null),
  stayEndDate: dateKey.default(null),
});

export const ratePlanWriteSchema = z.object({
  publicName: z.string().max(120).optional(),
  internalName: z.string().max(120).optional(),
  code: z.string().max(40).optional(),
  publicDescription: z.string().max(2000).optional(),
  internalNotes: z.string().max(4000).optional(),
  currency: currency.optional().default("USD"),
  pricingMode: z.enum(["room_base", "independent", "derived_percent", "derived_fixed"]).optional().default("room_base"),
  applicableRoomTypeIds: z.array(z.string().min(1)).optional().default([]),
  appliesToEntireVilla: z.boolean().optional().default(false),
  villaConfigurationId: z.string().nullable().optional().default(null),
  parentRatePlanId: z.string().nullable().optional().default(null),
  adjustmentDirection: z.enum(["increase", "decrease"]).nullable().optional().default(null),
  adjustmentPercentBps: z.number().int().nullable().optional().default(null),
  adjustmentPercent: z.number().nullable().optional(),
  adjustmentAmountMinor: z.number().int().nullable().optional().default(null),
  adjustmentAmountMajor: z.number().nullable().optional(),
  independentRates: z
    .array(
      z.object({
        roomTypeId: z.string().min(1),
        amountMinor: z.number().int().optional(),
        amountMajor: z.number().optional(),
      })
    )
    .optional()
    .default([]),
  villaIndependentNightlyMinor: z.number().int().nullable().optional().default(null),
  villaIndependentNightlyMajor: z.number().nullable().optional(),
  mealPlan: mealPlanSchema.optional(),
  cancellationPolicy: cancellationPolicySchema.optional(),
  paymentPolicy: paymentPolicySchema.optional(),
  restrictions: restrictionsSchema.optional(),
  includedServices: z.array(z.string().max(120)).max(30).optional().default([]),
  displayOrder: z.number().int().optional().default(0),
  version: z.number().int().min(0).optional(),
  wizardStep: z.number().int().min(1).max(7).optional(),
});

export const ratePlanListQuerySchema = z.object({
  search: z.string().optional(),
  roomTypeId: z.string().optional(),
  entireVilla: z.enum(["true", "false"]).optional(),
  lifecycleStatus: z.enum(["draft", "active", "inactive", "archived", "all"]).optional(),
  currency: currency.optional(),
  pricingMode: z.enum(["room_base", "independent", "derived_percent", "derived_fixed"]).optional(),
  mealPlan: z.string().optional(),
  cancellationType: z.string().optional(),
});

export const pricingPreviewSchema = z.object({
  accommodation:
    z.object({
      kind: z.literal("room_type"),
      roomTypeId: z.string().min(1),
    }).or(
      z.object({
        kind: z.literal("entire_villa"),
        villaConfigurationId: z.string().min(1),
      })
    ),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.number().int().min(1).max(50).optional().default(2),
  adults: z.number().int().min(0).max(50).optional(),
  children: z.number().int().min(0).max(50).optional(),
  infants: z.number().int().min(0).max(20).optional(),
  childAges: z.array(z.number().int().min(0).max(21)).optional(),
  infantAges: z.array(z.number().int().min(0).max(5)).optional(),
  currency: currency.optional().default("USD"),
  ratePlanIds: z.array(z.string().min(1)).optional(),
  includeDrafts: z.boolean().optional().default(true),
  adminQuoteOverride: z
    .object({
      amountMinor: z.number().int().positive().optional(),
      amountMajor: z.number().positive().optional(),
      reason: z.string().min(3).max(500),
    })
    .optional(),
});

export const villaBasePriceSchema = z.object({
  villaConfigurationId: z.string().min(1),
  basePriceMinor: z.number().int().positive().optional(),
  basePriceMajor: z.number().positive().optional(),
  currency: currency,
  version: z.number().int().optional(),
});

export type RatePlanWriteInput = z.infer<typeof ratePlanWriteSchema>;
export type PricingPreviewInput = z.infer<typeof pricingPreviewSchema>;
