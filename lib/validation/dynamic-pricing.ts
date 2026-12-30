import { z } from "zod";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const currency = z.enum(["USD", "LKR"]);
const lifecycle = z.enum(["draft", "active", "inactive", "archived"]);
const adjustmentType = z.enum(["fixed_nightly", "percent", "fixed_amount"]);
const direction = z.enum(["increase", "decrease"]);

export const seasonalRateWriteSchema = z.object({
  name: z.string().max(120).optional(),
  code: z.string().max(40).optional(),
  startDate: dateKey.optional(),
  endDate: dateKey.optional(),
  applicableRoomTypeIds: z.array(z.string().min(1)).optional().default([]),
  applicableRatePlanIds: z.array(z.string().min(1)).optional().default([]),
  appliesToEntireVilla: z.boolean().optional().default(false),
  villaConfigurationId: z.string().nullable().optional().default(null),
  adjustmentType: adjustmentType.optional().default("fixed_nightly"),
  adjustmentDirection: direction.nullable().optional().default(null),
  amountMinor: z.number().int().nullable().optional().default(null),
  amountMajor: z.number().nullable().optional(),
  percentBps: z.number().int().nullable().optional().default(null),
  percent: z.number().nullable().optional(),
  currency: currency.optional().default("USD"),
  priority: z.number().int().min(0).max(1000).optional().default(0),
  lifecycleStatus: lifecycle.optional(),
  internalNotes: z.string().max(4000).optional().default(""),
  version: z.number().int().min(0).optional(),
});

export const seasonalRateListQuerySchema = z.object({
  search: z.string().optional(),
  lifecycleStatus: z.enum(["draft", "active", "inactive", "archived", "all"]).optional(),
  roomTypeId: z.string().optional(),
});

export const dailyRateWriteSchema = z.object({
  roomTypeId: z.string().nullable().optional().default(null),
  villaConfigurationId: z.string().nullable().optional().default(null),
  ratePlanId: z.string().min(1),
  dateKey: dateKey.optional(),
  startDate: dateKey.optional(),
  endDate: dateKey.optional(),
  amountMinor: z.number().int().optional(),
  amountMajor: z.number().optional(),
  currency: currency.optional().default("USD"),
  internalNotes: z.string().max(4000).optional().default(""),
  version: z.number().int().min(0).optional(),
  confirmBulk: z.boolean().optional().default(false),
});

export const dailyRateListQuerySchema = z.object({
  search: z.string().optional(),
  roomTypeId: z.string().optional(),
  ratePlanId: z.string().optional(),
  startDate: dateKey.optional(),
  endDate: dateKey.optional(),
});

export const dailyRateRemoveSchema = z.object({
  id: z.string().min(1).optional(),
  roomTypeId: z.string().nullable().optional(),
  villaConfigurationId: z.string().nullable().optional(),
  ratePlanId: z.string().optional(),
  dateKey: dateKey.optional(),
  startDate: dateKey.optional(),
  endDate: dateKey.optional(),
  confirmBulk: z.boolean().optional().default(false),
});

export const weekendPricingWriteSchema = z.object({
  enabled: z.boolean().optional().default(false),
  weekdays: z.array(z.number().int().min(0).max(6)).optional().default([5, 6]),
  adjustmentType: adjustmentType.optional().default("percent"),
  adjustmentDirection: direction.nullable().optional().default("increase"),
  amountMinor: z.number().int().nullable().optional().default(null),
  amountMajor: z.number().nullable().optional(),
  percentBps: z.number().int().nullable().optional().default(null),
  percent: z.number().nullable().optional(),
  currency: currency.optional().default("USD"),
  stackingPolicy: z.enum(["after_season", "skip_when_season", "skip_when_override"]).optional().default("after_season"),
  lifecycleStatus: lifecycle.optional().default("draft"),
  internalNotes: z.string().max(4000).optional().default(""),
  version: z.number().int().min(0).optional(),
});

export const occupancyRuleWriteSchema = z.object({
  name: z.string().max(120).optional(),
  roomTypeId: z.string().nullable().optional().default(null),
  villaConfigurationId: z.string().nullable().optional().default(null),
  ratePlanId: z.string().nullable().optional().default(null),
  includedGuests: z.number().int().min(1).max(50).optional().default(2),
  extraAdultAmountMinor: z.number().int().optional(),
  extraAdultAmountMajor: z.number().optional(),
  extraChildAmountMinor: z.number().int().nullable().optional().default(null),
  extraChildAmountMajor: z.number().nullable().optional(),
  extraInfantAmountMinor: z.number().int().nullable().optional().default(null),
  extraInfantAmountMajor: z.number().nullable().optional(),
  childAgeMax: z.number().int().min(0).max(21).nullable().optional().default(null),
  infantAgeMax: z.number().int().min(0).max(5).nullable().optional().default(null),
  chargeBasis: z.enum(["per_night", "per_stay"]).optional().default("per_night"),
  currency: currency.optional().default("USD"),
  mealOccupancyChargeMinor: z.number().int().nullable().optional().default(null),
  mealOccupancyChargeMajor: z.number().nullable().optional(),
  lifecycleStatus: lifecycle.optional(),
  internalNotes: z.string().max(4000).optional().default(""),
  version: z.number().int().min(0).optional(),
});

export const occupancyRuleListQuerySchema = z.object({
  search: z.string().optional(),
  lifecycleStatus: z.enum(["draft", "active", "inactive", "archived", "all"]).optional(),
  roomTypeId: z.string().optional(),
});

export type SeasonalRateWriteInput = z.infer<typeof seasonalRateWriteSchema>;
export type DailyRateWriteInput = z.infer<typeof dailyRateWriteSchema>;
export type WeekendPricingWriteInput = z.infer<typeof weekendPricingWriteSchema>;
export type OccupancyRuleWriteInput = z.infer<typeof occupancyRuleWriteSchema>;
