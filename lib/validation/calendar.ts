import { z } from "zod";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const currency = z.enum(["USD", "LKR"]);

export const calendarQuerySchema = z.object({
  startDate: dateKey.optional(),
  view: z.enum(["7", "14", "28", "month"]).optional().default("14"),
  roomTypeId: z.string().optional(),
  ratePlanId: z.string().optional(),
  villa: z.enum(["true", "false"]).optional(),
  currency: currency.optional().default("USD"),
});

export const calendarPreviewSchema = z.object({
  dateKey,
  roomTypeId: z.string().nullable().optional(),
  villaConfigurationId: z.string().nullable().optional(),
  ratePlanId: z.string().min(1),
  amountMinor: z.number().int().positive().optional(),
  amountMajor: z.number().positive().optional(),
  currency: currency.optional().default("USD"),
  reason: z.string().max(500).optional(),
  version: z.number().int().min(0).optional(),
});

export const calendarBulkSchema = z.object({
  roomTypeIds: z.array(z.string().min(1)).optional().default([]),
  villaConfigurationId: z.string().nullable().optional().default(null),
  ratePlanIds: z.array(z.string().min(1)).min(1),
  dates: z.array(dateKey).min(1),
  weekdays: z.array(z.number().int().min(0).max(6)).optional(),
  operation: z.enum(["set_fixed", "increase_percent", "decrease_percent", "increase_amount", "decrease_amount", "remove_overrides"]),
  amountMinor: z.number().int().positive().optional(),
  amountMajor: z.number().positive().optional(),
  percentBps: z.number().int().positive().optional(),
  percent: z.number().positive().optional(),
  currency: currency.optional().default("USD"),
  previewFingerprint: z.string().optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
  confirm: z.boolean().optional().default(false),
});

export const restrictionWriteSchema = z.object({
  roomTypeId: z.string().nullable().optional().default(null),
  villaConfigurationId: z.string().nullable().optional().default(null),
  ratePlanId: z.string().nullable().optional().default(null),
  startDate: dateKey,
  endDate: dateKey,
  minStay: z.number().int().nullable().optional().default(null),
  maxStay: z.number().int().nullable().optional().default(null),
  closedToArrival: z.boolean().optional().default(false),
  closedToDeparture: z.boolean().optional().default(false),
  stopSell: z.boolean().optional().default(false),
  priority: z.number().int().min(0).max(1000).optional().default(0),
  lifecycleStatus: z.enum(["draft", "active", "inactive", "archived"]).optional().default("active"),
  internalNotes: z.string().max(4000).optional().default(""),
  version: z.number().int().min(0).optional(),
});

export const restrictionListQuerySchema = z.object({
  roomTypeId: z.string().optional(),
  ratePlanId: z.string().optional(),
  startDate: dateKey.optional(),
  endDate: dateKey.optional(),
  lifecycleStatus: z.enum(["draft", "active", "inactive", "archived", "all"]).optional(),
});

export const calendarHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(40),
});

export type CalendarBulkInput = z.infer<typeof calendarBulkSchema>;
export type RestrictionWriteInput = z.infer<typeof restrictionWriteSchema>;
