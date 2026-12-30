import type { ObjectId } from "mongodb";
import type { BookingSource, PaymentStatus, ReservationStatus } from "@/lib/domain/reservations/types";
import { dateKey } from "@/lib/services/stay-dates";

export const RESERVATION_STATUSES: ReservationStatus[] = [
  "pending",
  "confirmed",
  "declined",
  "expired",
  "cancelled",
  "checked_in",
  "checked_out",
  "no_show",
];

export type StoredBooking = {
  _id: ObjectId;
  roomId?: string;
  roomName?: string;
  guestName?: string;
  guestEmail?: string;
  guestPhone?: string;
  guest?: { name?: string; email?: string; phone?: string; adults?: number; children?: number; infants?: number };
  checkIn?: Date | string;
  checkOut?: Date | string;
  guests?: number;
  specialRequests?: string;
  status?: string;
  whatsappSent?: boolean;
  total?: number;
  currency?: string;
  bookingReference?: string;
  reference?: string;
  source?: string;
  paymentStatus?: string;
  paymentMethod?: string;
  pricingSnapshot?: Record<string, unknown>;
  internalNotes?: string;
  bookingMode?: string;
  version?: number;
  createdAt?: Date | string;
  updatedAt?: Date | string;
  modificationAdjustments?: Array<Record<string, unknown>>;
};

export type StoredReservationItem = {
  _id: ObjectId;
  bookingId: ObjectId;
  roomTypeId?: ObjectId | string;
  roomTypeName?: string;
  quantity?: number;
  assignedUnitIds?: Array<ObjectId | string>;
  guests?: { adults?: number; children?: number; infants?: number };
  ratePlanId?: ObjectId | string;
  ratePlanName?: string;
  nightlyBreakdown?: Array<{ dateKey: string; amountMinor: number; currency: string }>;
  lineSubtotalMinor?: number;
  status?: string;
};

export type StoredPayment = {
  _id: ObjectId;
  bookingId?: ObjectId | string;
  amount?: number;
  amountMinor?: number;
  currency?: string;
  method?: string;
  status?: string;
  recordedAt?: Date | string;
  kind?: string;
  reference?: string;
  note?: string;
  reason?: string;
  actorUid?: string;
  paidAt?: Date | string;
  reversesPaymentId?: string;
  reversedByPaymentId?: string;
};

export function asDate(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string" && value) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

export function bookingDateKey(value: unknown): string | null {
  const date = asDate(value);
  return date ? dateKey(date) : null;
}

export function recordedText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function guestNameOf(booking: StoredBooking): string | null {
  return recordedText(booking.guest?.name) || recordedText(booking.guestName);
}

export function guestEmailOf(booking: StoredBooking): string | null {
  return recordedText(booking.guest?.email) || recordedText(booking.guestEmail);
}

export function guestPhoneOf(booking: StoredBooking): string | null {
  return recordedText(booking.guest?.phone) || recordedText(booking.guestPhone);
}

export function reservationReferenceOf(booking: StoredBooking): string {
  return recordedText(booking.bookingReference) || recordedText(booking.reference) || booking._id.toString();
}

export function reservationStatusOf(booking: StoredBooking): ReservationStatus {
  const status = recordedText(booking.status);
  if (status && RESERVATION_STATUSES.includes(status as ReservationStatus)) {
    return status as ReservationStatus;
  }
  return "pending";
}

export function paymentStatusOf(booking: StoredBooking, payments: StoredPayment[]): PaymentStatus | null {
  const recorded = recordedText(booking.paymentStatus);
  if (recorded) return recorded as PaymentStatus;
  if (!payments.length) return null;
  return null;
}

export function paymentMethodOf(booking: StoredBooking, payments: StoredPayment[]): string | null {
  const recorded = recordedText(booking.paymentMethod);
  if (recorded) return recorded;
  const fromPayment = payments.map((payment) => recordedText(payment.method)).find(Boolean);
  return fromPayment || null;
}

export function sourceOf(booking: StoredBooking): BookingSource | string | null {
  return recordedText(booking.source);
}

export function outstandingBalanceOf(input: {
  total: number | null;
  payments: StoredPayment[];
}): { amount: number; currency: string } | null {
  if (input.total == null || !input.payments.length) return null;
  const currency = recordedText(input.payments[0]?.currency);
  if (!currency) return null;
  let paid = 0;
  for (const payment of input.payments) {
    if (typeof payment.amount === "number") paid += payment.amount;
    else if (typeof payment.amountMinor === "number") paid += payment.amountMinor / 100;
    else return null;
  }
  return { amount: input.total - paid, currency };
}

export function syntheticLegacyItem(booking: StoredBooking) {
  return {
    id: `legacy-${booking._id.toString()}`,
    synthetic: true,
    roomTypeId: recordedText(booking.roomId),
    roomTypeName: recordedText(booking.roomName),
    quantity: 1,
    assignedUnitIds: [] as string[],
    guests: {
      adults: typeof booking.guests === "number" ? booking.guests : null,
      children: null,
      infants: null,
    },
    ratePlanId: null,
    ratePlanName: null,
    nightlyBreakdown: null,
    status: "active",
  };
}

export function serializeReservationItem(item: StoredReservationItem) {
  return {
    id: item._id.toString(),
    synthetic: false,
    roomTypeId: item.roomTypeId ? String(item.roomTypeId) : null,
    roomTypeName: recordedText(item.roomTypeName),
    quantity: typeof item.quantity === "number" ? item.quantity : null,
    assignedUnitIds: (item.assignedUnitIds || []).map((id) => String(id)),
    guests: item.guests
      ? {
          adults: typeof item.guests.adults === "number" ? item.guests.adults : null,
          children: typeof item.guests.children === "number" ? item.guests.children : null,
          infants: typeof item.guests.infants === "number" ? item.guests.infants : null,
        }
      : null,
    ratePlanId: item.ratePlanId ? String(item.ratePlanId) : null,
    ratePlanName: recordedText(item.ratePlanName),
    nightlyBreakdown: item.nightlyBreakdown || null,
    status: recordedText(item.status) || "active",
  };
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isLegacySingleRoomBooking(booking: StoredBooking, items: StoredReservationItem[]): boolean {
  if (booking.bookingMode === "entire_villa") return false;
  if (items.length > 1) return false;
  if (items.length === 1 && (items[0].quantity || 1) > 1) return false;
  return Boolean(recordedText(booking.roomId));
}
