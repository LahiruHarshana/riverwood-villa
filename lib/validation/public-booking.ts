import { z } from "zod";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates must use YYYY-MM-DD.");

export const publicQuoteRequestSchema = z.object({
  checkIn: dateKey,
  checkOut: dateKey,
  guests: z.number().int().min(1).optional(),
  adults: z.number().int().min(0).optional(),
  children: z.number().int().min(0).optional(),
  infants: z.number().int().min(0).optional(),
  bookingMode: z.enum(["rooms", "entire_villa"]).optional().default("rooms"),
  roomId: z.string().min(1).optional(),
  quantity: z.number().int().min(1).optional().default(1),
  ratePlanId: z.string().min(1).optional(),
  currency: z.string().min(3).max(3).optional(),
  items: z
    .array(
      z.object({
        roomTypeId: z.string().min(1),
        quantity: z.number().int().min(1).default(1),
        ratePlanId: z.string().min(1).optional(),
      })
    )
    .optional(),
});

export const publicBookingCreateSchema = z.object({
  roomId: z.string().min(1).optional(),
  quoteId: z.string().min(1).optional(),
  bookingMode: z.enum(["rooms", "entire_villa"]).optional(),
  items: z
    .array(
      z.object({
        roomTypeId: z.string().min(1),
        quantity: z.number().int().min(1).default(1),
        ratePlanId: z.string().min(1).optional(),
      })
    )
    .optional(),
  guestName: z.string().min(1).optional(),
  guestEmail: z.string().email().optional(),
  guestPhone: z.string().min(1).optional(),
  guest: z
    .object({
      name: z.string().min(1),
      email: z.string().email(),
      phone: z.string().min(1),
    })
    .optional(),
  checkIn: z.string().min(1),
  checkOut: z.string().min(1),
  guests: z.number().min(1).optional(),
  adults: z.number().int().min(0).optional(),
  children: z.number().int().min(0).optional(),
  infants: z.number().int().min(0).optional(),
  specialRequests: z.string().optional(),
  paymentMethod: z.enum(["pay_at_hotel", "pay_at_property", "bank_transfer"]).optional(),
  currency: z.string().min(3).max(3).optional(),
  ratePlanId: z.string().min(1).optional(),
  total: z.number().optional(),
});

export type PublicQuoteRequest = z.infer<typeof publicQuoteRequestSchema>;
export type PublicBookingCreate = z.infer<typeof publicBookingCreateSchema>;

export function isLegacyPublicBookingBody(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const value = body as Record<string, unknown>;
  return (
    typeof value.roomId === "string" &&
    value.quoteId == null &&
    value.items == null &&
    value.bookingMode == null &&
    value.guest == null
  );
}
