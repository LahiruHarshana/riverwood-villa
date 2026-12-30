import { z } from "zod";

export const recordPaymentSchema = z.object({
  kind: z.enum(["deposit", "balance", "refund", "correction"]),
  amountMinor: z.number().int().positive(),
  currency: z.string().min(3).max(3),
  method: z.enum(["pay_at_property", "bank_transfer", "pay_at_hotel"]),
  reference: z.string().trim().max(80).optional(),
  paidAt: z.string().min(1),
  note: z.string().trim().max(500).optional(),
  reason: z.string().trim().max(500).optional(),
  confirm: z.literal(true),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export const reversePaymentSchema = z.object({
  reason: z.string().trim().min(1).max(500),
  confirm: z.literal(true),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export const retryNotificationSchema = z.object({
  confirm: z.literal(true),
});
