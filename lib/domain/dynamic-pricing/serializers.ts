import { minorToMajor } from "@/lib/domain/money/money";
import type {
  DailyRateDocument,
  OccupancyRuleDocument,
  SeasonalRateDocument,
  WeekendPricingDocument,
} from "@/lib/domain/dynamic-pricing/types";

const LIFECYCLE_LABELS = {
  draft: "Draft",
  active: "Active configuration",
  inactive: "Inactive",
  archived: "Archived",
} as const;

export function serializeSeasonalRate(doc: SeasonalRateDocument) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    code: doc.code,
    startDate: doc.startDate,
    endDate: doc.endDate,
    applicableRoomTypeIds: doc.applicableRoomTypeIds.map((id) => id.toString()),
    applicableRatePlanIds: doc.applicableRatePlanIds.map((id) => id.toString()),
    appliesToEntireVilla: doc.appliesToEntireVilla,
    villaConfigurationId: doc.villaConfigurationId ? doc.villaConfigurationId.toString() : null,
    adjustmentType: doc.adjustmentType,
    adjustmentDirection: doc.adjustmentDirection,
    amountMinor: doc.amountMinor,
    amountMajor: doc.amountMinor != null ? minorToMajor(doc.amountMinor) : null,
    percentBps: doc.percentBps,
    percent: doc.percentBps != null ? doc.percentBps / 100 : null,
    currency: doc.currency,
    priority: doc.priority,
    lifecycleStatus: doc.lifecycleStatus,
    lifecycleLabel: LIFECYCLE_LABELS[doc.lifecycleStatus],
    internalNotes: doc.internalNotes,
    version: doc.version,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function serializeDailyRate(doc: DailyRateDocument) {
  return {
    id: doc._id.toString(),
    roomTypeId: doc.roomTypeId ? doc.roomTypeId.toString() : null,
    villaConfigurationId: doc.villaConfigurationId ? doc.villaConfigurationId.toString() : null,
    ratePlanId: doc.ratePlanId.toString(),
    dateKey: doc.dateKey,
    amountMinor: doc.amountMinor,
    amountMajor: minorToMajor(doc.amountMinor),
    currency: doc.currency,
    internalNotes: doc.internalNotes,
    version: doc.version,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function serializeWeekendPricing(doc: WeekendPricingDocument) {
  return {
    id: doc._id,
    enabled: doc.enabled,
    weekdays: doc.weekdays,
    adjustmentType: doc.adjustmentType,
    adjustmentDirection: doc.adjustmentDirection,
    amountMinor: doc.amountMinor,
    amountMajor: doc.amountMinor != null ? minorToMajor(doc.amountMinor) : null,
    percentBps: doc.percentBps,
    percent: doc.percentBps != null ? doc.percentBps / 100 : null,
    currency: doc.currency,
    stackingPolicy: doc.stackingPolicy,
    lifecycleStatus: doc.lifecycleStatus,
    lifecycleLabel: LIFECYCLE_LABELS[doc.lifecycleStatus],
    internalNotes: doc.internalNotes,
    version: doc.version,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function serializeOccupancyRule(doc: OccupancyRuleDocument) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    roomTypeId: doc.roomTypeId ? doc.roomTypeId.toString() : null,
    villaConfigurationId: doc.villaConfigurationId ? doc.villaConfigurationId.toString() : null,
    ratePlanId: doc.ratePlanId ? doc.ratePlanId.toString() : null,
    includedGuests: doc.includedGuests,
    extraAdultAmountMinor: doc.extraAdultAmountMinor,
    extraAdultAmountMajor: minorToMajor(doc.extraAdultAmountMinor),
    extraChildAmountMinor: doc.extraChildAmountMinor,
    extraChildAmountMajor: doc.extraChildAmountMinor != null ? minorToMajor(doc.extraChildAmountMinor) : null,
    extraInfantAmountMinor: doc.extraInfantAmountMinor,
    extraInfantAmountMajor: doc.extraInfantAmountMinor != null ? minorToMajor(doc.extraInfantAmountMinor) : null,
    childAgeMax: doc.childAgeMax,
    infantAgeMax: doc.infantAgeMax,
    chargeBasis: doc.chargeBasis,
    currency: doc.currency,
    mealOccupancyChargeMinor: doc.mealOccupancyChargeMinor,
    lifecycleStatus: doc.lifecycleStatus,
    lifecycleLabel: LIFECYCLE_LABELS[doc.lifecycleStatus],
    internalNotes: doc.internalNotes,
    version: doc.version,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
