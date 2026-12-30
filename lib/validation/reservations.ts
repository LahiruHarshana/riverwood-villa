import { z } from "zod";
import { RESERVATION_STATUSES } from "@/lib/domain/reservations/compatibility";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date.");

export const reservationTransitionSchema = z.object({
  status: z.enum(RESERVATION_STATUSES as [string, ...string[]]),
  reason: z.string().trim().max(1000).optional(),
  expectedVersion: z.number().int().min(0).optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  confirm: z.boolean().optional(),
});

export const reservationGuestUpdateSchema = z.object({
  guestName: z.string().trim().min(1).max(200),
  guestEmail: z.string().trim().email().max(200),
  guestPhone: z.string().trim().min(3).max(40),
  specialRequests: z.string().trim().max(2000).optional(),
  expectedVersion: z.number().int().min(0).optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const reservationNoteSchema = z.object({
  note: z.string().trim().min(1).max(4000),
  expectedVersion: z.number().int().min(0).optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const reservationModifyPreviewSchema = z.object({
  checkIn: dateKey,
  checkOut: dateKey,
  roomId: z.string().trim().min(1).optional(),
});

export const reservationModifySchema = reservationModifyPreviewSchema.extend({
  priceDecision: z.enum(["keep_original_snapshot", "record_staff_adjustment"]),
  staffAdjustmentNote: z.string().trim().max(1000).optional(),
  expectedVersion: z.number().int().min(0),
  idempotencyKey: z.string().trim().min(8).max(120),
  confirm: z.literal(true),
});

export const reservationAssignSchema = z.object({
  itemId: z.string().trim().min(1),
  unitIds: z.array(z.string().trim().min(1)).min(1),
  expectedVersion: z.number().int().min(0),
  idempotencyKey: z.string().trim().min(8).max(120),
  confirm: z.literal(true),
});
