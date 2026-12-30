import type { ObjectId } from "mongodb";
import type { SupportedCurrency } from "@/lib/domain/money/types";

export type CalendarView = "7" | "14" | "28" | "month";

export type RestrictionLifecycle = "draft" | "active" | "inactive" | "archived";

export type CalendarRestrictionDocument = {
  _id: ObjectId;
  roomTypeId: ObjectId | null;
  villaConfigurationId: ObjectId | null;
  ratePlanId: ObjectId | null;
  startDate: string;
  endDate: string;
  minStay: number | null;
  maxStay: number | null;
  closedToArrival: boolean;
  closedToDeparture: boolean;
  stopSell: boolean;
  priority: number;
  lifecycleStatus: RestrictionLifecycle;
  internalNotes: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  updatedBy: string;
};

export type RestrictionEventDocument = {
  _id: ObjectId;
  restrictionId: ObjectId;
  action: string;
  actorUid: string;
  before: unknown;
  after: unknown;
  createdAt: Date;
};

export type CalendarBatchDocument = {
  _id: ObjectId;
  idempotencyKey: string;
  requestHash: string;
  previewFingerprint: string;
  status: "previewed" | "applied" | "failed";
  actorUid: string;
  preview: unknown;
  result: unknown;
  createdAt: Date;
  updatedAt: Date;
};

export type CalendarEventDocument = {
  _id: ObjectId;
  action: string;
  actorUid: string;
  dateKey: string | null;
  roomTypeId: string | null;
  ratePlanId: string | null;
  before: unknown;
  after: unknown;
  createdAt: Date;
};

export type CalendarLockDocument = {
  _id: "calendar";
  version: number;
  updatedAt: Date;
};

export type BulkOperation =
  | "set_fixed"
  | "increase_percent"
  | "decrease_percent"
  | "increase_amount"
  | "decrease_amount"
  | "remove_overrides";

export type ResolvedRestriction = {
  minStay: number | null;
  maxStay: number | null;
  closedToArrival: boolean;
  closedToDeparture: boolean;
  stopSell: boolean;
  source: "explicit" | "inherited" | "none";
  restrictionId: string | null;
  explanation: string;
};

export type CalendarRateCell = {
  dateKey: string;
  roomTypeId: string | null;
  villaConfigurationId: string | null;
  ratePlanId: string;
  ratePlanName: string;
  currency: SupportedCurrency;
  baseAmountMinor: number;
  parentRateMinor: number | null;
  seasonalAdjustment: string | null;
  weekendAdjustment: string | null;
  dailyOverrideMinor: number | null;
  dailyOverrideId: string | null;
  dailyOverrideVersion: number | null;
  effectiveAmountMinor: number;
  source: string;
  sourceLabel: string;
  rounding: string;
  explanation: string[];
};

export const CALENDAR_LIMITS = {
  maxDays: 31,
  maxBulkCells: 200,
  defaultDays: 14,
} as const;
