import type { ObjectId } from "mongodb";
import type { SupportedCurrency } from "@/lib/domain/money/types";

export type DynamicPricingLifecycle = "draft" | "active" | "inactive" | "archived";

export type RateAdjustmentType = "fixed_nightly" | "percent" | "fixed_amount";
export type AdjustmentDirection = "increase" | "decrease";

export type WeekendStackingPolicy = "after_season" | "skip_when_season" | "skip_when_override";

export type OccupancyChargeBasis = "per_night" | "per_stay";

export const DYNAMIC_PRICING_LIMITS = {
  maxNameLength: 120,
  maxCodeLength: 40,
  maxNotesLength: 4000,
  maxPriority: 1000,
  minPriority: 0,
} as const;

export type SeasonalRateDocument = {
  _id: ObjectId;
  name: string;
  code: string;
  normalizedCode: string;
  startDate: string;
  endDate: string;
  applicableRoomTypeIds: ObjectId[];
  applicableRatePlanIds: ObjectId[];
  appliesToEntireVilla: boolean;
  villaConfigurationId: ObjectId | null;
  adjustmentType: RateAdjustmentType;
  adjustmentDirection: AdjustmentDirection | null;
  amountMinor: number | null;
  percentBps: number | null;
  currency: SupportedCurrency;
  priority: number;
  lifecycleStatus: DynamicPricingLifecycle;
  internalNotes: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  updatedBy: string;
};

export type SeasonalRateEventDocument = {
  _id: ObjectId;
  seasonalRateId: ObjectId;
  action: string;
  actorUid: string;
  before: unknown;
  after: unknown;
  createdAt: Date;
};

export type DailyRateDocument = {
  _id: ObjectId;
  roomTypeId: ObjectId | null;
  villaConfigurationId: ObjectId | null;
  ratePlanId: ObjectId;
  dateKey: string;
  amountMinor: number;
  currency: SupportedCurrency;
  internalNotes: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  updatedBy: string;
};

export type DailyRateEventDocument = {
  _id: ObjectId;
  dailyRateId: ObjectId | null;
  action: string;
  actorUid: string;
  before: unknown;
  after: unknown;
  createdAt: Date;
};

export type WeekendPricingDocument = {
  _id: "default";
  enabled: boolean;
  weekdays: number[];
  adjustmentType: RateAdjustmentType;
  adjustmentDirection: AdjustmentDirection | null;
  amountMinor: number | null;
  percentBps: number | null;
  currency: SupportedCurrency;
  stackingPolicy: WeekendStackingPolicy;
  lifecycleStatus: DynamicPricingLifecycle;
  internalNotes: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
};

export type WeekendPricingEventDocument = {
  _id: ObjectId;
  action: string;
  actorUid: string;
  before: unknown;
  after: unknown;
  createdAt: Date;
};

export type OccupancyRuleDocument = {
  _id: ObjectId;
  name: string;
  roomTypeId: ObjectId | null;
  villaConfigurationId: ObjectId | null;
  ratePlanId: ObjectId | null;
  includedGuests: number;
  extraAdultAmountMinor: number;
  extraChildAmountMinor: number | null;
  extraInfantAmountMinor: number | null;
  childAgeMax: number | null;
  infantAgeMax: number | null;
  chargeBasis: OccupancyChargeBasis;
  currency: SupportedCurrency;
  mealOccupancyChargeMinor: number | null;
  lifecycleStatus: DynamicPricingLifecycle;
  internalNotes: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  updatedBy: string;
};

export type OccupancyRuleEventDocument = {
  _id: ObjectId;
  occupancyRuleId: ObjectId;
  action: string;
  actorUid: string;
  before: unknown;
  after: unknown;
  createdAt: Date;
};

export type DynamicPricingLockDocument = {
  _id: "rules";
  version: number;
  updatedAt: Date;
};

export type NightPriceSource =
  | "admin_quote_override"
  | "daily_override"
  | "seasonal_rate"
  | "weekend_adjustment"
  | "rate_plan"
  | "room_base";

export type NightlyBreakdownLine = {
  dateKey: string;
  weekday: number;
  baseRateMinor: number;
  ratePlanNightlyMinor: number;
  season: { id: string; name: string; code: string; amountMinor: number; adjustmentLabel: string } | null;
  weekend: { applied: boolean; skippedReason: string | null; amountMinor: number | null; adjustmentLabel: string | null } | null;
  dailyOverride: { id: string; amountMinor: number } | null;
  derivedAdjustment: string | null;
  occupancyExtrasMinor: number;
  accommodationMinor: number;
  finalNightlyMinor: number;
  source: NightPriceSource;
  rounding: string;
  explanation: string[];
};
