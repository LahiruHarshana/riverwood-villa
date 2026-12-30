import type { ObjectId } from "mongodb";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import type { PaymentMethodSetting } from "@/lib/domain/settings/types";

export type RatePlanLifecycle = "draft" | "active" | "inactive" | "archived";

export type RatePlanPricingMode =
  | "room_base"
  | "independent"
  | "derived_percent"
  | "derived_fixed";

export type AdjustmentDirection = "increase" | "decrease";

export type MealArrangement =
  | "room_only"
  | "breakfast"
  | "lunch"
  | "dinner"
  | "half_board"
  | "full_board"
  | "all_inclusive"
  | "custom";

export type MealKind = "breakfast" | "lunch" | "dinner";

export type CancellationPolicyType =
  | "free"
  | "non_refundable"
  | "partially_refundable"
  | "custom";

export type PenaltyType = "none" | "percent" | "first_night" | "fixed_amount" | "full_stay";

export type PrepaymentType = "none" | "percent_deposit" | "fixed_deposit" | "full";

export type MealPlanConfig = {
  arrangement: MealArrangement;
  displayName: string;
  includedMeals: MealKind[];
  guestDescription: string;
  internalNotes: string;
  includedInNightlyRate: boolean;
  supplement: {
    enabled: boolean;
    amountMinor: number | null;
    currency: SupportedCurrency | null;
    chargeBasis: "per_stay" | "per_night" | "per_person_per_night" | null;
  };
};

export type CancellationWindow = {
  daysBeforeArrival: number;
  penaltyType: PenaltyType;
  percentBps: number | null;
  amountMinor: number | null;
  currency: SupportedCurrency | null;
};

export type NoShowPolicy = {
  penaltyType: PenaltyType;
  percentBps: number | null;
  amountMinor: number | null;
  currency: SupportedCurrency | null;
};

export type CancellationPolicy = {
  type: CancellationPolicyType;
  windows: CancellationWindow[];
  noShow: NoShowPolicy;
  cutoffTime: string | null;
  guestSummary: string;
};

export type PaymentPolicy = {
  eligibleMethods: PaymentMethodSetting[];
  prepayment: PrepaymentType;
  depositPercentBps: number | null;
  depositAmountMinor: number | null;
  depositCurrency: SupportedCurrency | null;
  depositDueDaysBeforeArrival: number | null;
  instructionsSummary: string;
};

export type BookingRestrictions = {
  minNights: number | null;
  maxNights: number | null;
  minAdvanceDays: number | null;
  maxAdvanceDays: number | null;
  arrivalWeekdays: number[] | null;
  departureWeekdays: number[] | null;
  saleStartDate: string | null;
  saleEndDate: string | null;
  stayStartDate: string | null;
  stayEndDate: string | null;
};

export type IndependentRoomRate = {
  roomTypeId: ObjectId;
  amountMinor: number;
};

export type RatePlanDocument = {
  _id: ObjectId;
  code: string;
  normalizedCode: string;
  publicName: string;
  internalName: string;
  publicDescription: string;
  internalNotes: string;
  lifecycleStatus: RatePlanLifecycle;
  publicBookingEnabled: boolean;
  currency: SupportedCurrency;
  pricingMode: RatePlanPricingMode;
  applicableRoomTypeIds: ObjectId[];
  appliesToEntireVilla: boolean;
  villaConfigurationId: ObjectId | null;
  parentRatePlanId: ObjectId | null;
  adjustmentDirection: AdjustmentDirection | null;
  adjustmentPercentBps: number | null;
  adjustmentAmountMinor: number | null;
  independentRates: IndependentRoomRate[];
  villaIndependentNightlyMinor: number | null;
  mealPlan: MealPlanConfig;
  cancellationPolicy: CancellationPolicy;
  paymentPolicy: PaymentPolicy;
  restrictions: BookingRestrictions;
  includedServices: string[];
  displayOrder: number;
  version: number;
  needsAttention: boolean;
  attentionReasons: string[];
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
  archivedBy: string | null;
  schemaVersion: 1;
};

export type RatePlanEventDocument = {
  _id: ObjectId;
  ratePlanId: ObjectId;
  action: string;
  actorUid: string;
  summary: string;
  beforeVersion: number | null;
  afterVersion: number;
  createdAt: Date;
};

export type RatePlanGraphLockDocument = {
  _id: "graph";
  version: number;
  updatedAt: Date;
};

export type AccommodationTarget =
  | { kind: "room_type"; roomTypeId: string }
  | { kind: "entire_villa"; villaConfigurationId: string };

export const RATE_PLAN_LIMITS = {
  maxPlans: 200,
  maxDependencyDepth: 3,
  maxCodeLength: 40,
  maxNameLength: 120,
  maxDescriptionLength: 2000,
  maxNotesLength: 4000,
  maxIncludedServices: 30,
  maxCancellationWindows: 8,
  maxPercentBps: 100_000,
  minPositiveMinor: 1,
  maxMinor: Number.MAX_SAFE_INTEGER,
} as const;

export const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export const MEAL_ARRANGEMENT_LABELS: Record<MealArrangement, string> = {
  room_only: "Room only",
  breakfast: "Breakfast included",
  lunch: "Lunch included",
  dinner: "Dinner included",
  half_board: "Half board",
  full_board: "Full board",
  all_inclusive: "All inclusive",
  custom: "Custom meal arrangement",
};

export const PRICING_MODE_LABELS: Record<RatePlanPricingMode, string> = {
  room_base: "Room base price",
  independent: "Independent price",
  derived_percent: "Derived percentage",
  derived_fixed: "Derived fixed amount",
};

export const LIFECYCLE_LABELS: Record<RatePlanLifecycle, string> = {
  draft: "Draft",
  active: "Active configuration",
  inactive: "Inactive",
  archived: "Archived",
};
