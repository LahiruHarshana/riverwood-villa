import { z } from "zod";
import { MANUAL_BOOKING_SOURCES, MANUAL_PAYMENT_METHODS } from "@/lib/domain/reservations/manual-booking";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date.");

const itemSchema = z.object({
  roomTypeId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(20),
});

export const manualBookingPreviewSchema = z.object({
  source: z.enum(MANUAL_BOOKING_SOURCES),
  externalReference: z.string().trim().max(120).optional(),
  guestName: z.string().trim().min(1).max(200),
  guestEmail: z.string().trim().email().max(200),
  guestPhone: z.string().trim().min(3).max(40),
  checkIn: dateKey,
  checkOut: dateKey,
  adults: z.number().int().min(1).max(30),
  children: z.number().int().min(0).max(30).default(0),
  bookingMode: z.enum(["rooms", "entire_villa"]).default("rooms"),
  items: z.array(itemSchema).max(20).default([]),
  paymentMethod: z.enum(MANUAL_PAYMENT_METHODS),
  specialRequests: z.string().trim().max(2000).optional(),
  internalNotes: z.string().trim().max(4000).optional(),
  currency: z.string().trim().min(3).max(3).optional(),
  priceDecision: z.enum(["use_quoted_price", "record_staff_adjustment"]).optional(),
  adjustedTotal: z.number().min(0).optional(),
  adjustmentReason: z.string().trim().max(1000).optional(),
});

export const manualBookingCreateSchema = manualBookingPreviewSchema.extend({
  priceDecision: z.enum(["use_quoted_price", "record_staff_adjustment"]),
  idempotencyKey: z.string().trim().min(8).max(120),
  confirm: z.literal(true),
});

export type ManualBookingPreviewInput = z.infer<typeof manualBookingPreviewSchema>;
export type ManualBookingCreateInput = z.infer<typeof manualBookingCreateSchema>;
