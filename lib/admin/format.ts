import type { Booking } from "@/lib/firestore/bookings";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import { SUPPORTED_CURRENCIES } from "@/lib/domain/money/types";
import { dateKey } from "@/lib/services/stay-dates";

export function reservationReference(booking: Pick<Booking, "id" | "bookingReference">): string {
  if (booking.bookingReference?.trim()) {
    return booking.bookingReference.trim();
  }
  return booking.id;
}

/** Compact label for tables; full reference remains available via title / copy. */
export function reservationReferenceLabel(booking: Pick<Booking, "id" | "bookingReference">): string {
  const full = reservationReference(booking);
  if (booking.bookingReference?.trim()) {
    return booking.bookingReference.trim();
  }
  if (full.length <= 14) return full;
  if (/^[a-f0-9]{24}$/i.test(full)) {
    return full.slice(-8).toUpperCase();
  }
  if (/^RW-/i.test(full)) return full;
  return full.length > 18 ? `${full.slice(0, 8)}…${full.slice(-4)}` : full;
}

export function formatPropertyDate(
  value: Date | string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }
): string {
  return new Intl.DateTimeFormat(undefined, options).format(new Date(value));
}

export function formatBookingNightCount(booking: Pick<Booking, "checkIn" | "checkOut">): number {
  const checkIn = new Date(booking.checkIn);
  const checkOut = new Date(booking.checkOut);
  const diff = checkOut.getTime() - checkIn.getTime();
  return Math.max(1, Math.round(diff / (1000 * 60 * 60 * 24)));
}

function normalizeCurrency(currency?: string): SupportedCurrency {
  const code = (currency || "USD").toUpperCase();
  if (SUPPORTED_CURRENCIES.includes(code as SupportedCurrency)) {
    return code as SupportedCurrency;
  }
  return "USD";
}

/**
 * Format a stored major-unit amount with its currency (no FX).
 * Examples: USD 240.00 · LKR 85,000.00
 */
export function formatMoney(amount: number | undefined, currency = "USD"): string {
  const value = Number(amount ?? 0);
  const cur = normalizeCurrency(currency);
  const fractionDigits = cur === "LKR" ? 0 : 2;
  try {
    const formatted = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(value);
    return `${cur} ${formatted}`;
  } catch {
    return `${cur} ${value.toFixed(fractionDigits)}`;
  }
}

export function bookingDateKey(booking: Pick<Booking, "checkIn" | "checkOut">, field: "checkIn" | "checkOut"): string {
  return dateKey(new Date(booking[field]));
}

/** Format integer minor units with two decimal places for rate-plan administration. */
export function formatMinorMoney(amountMinor: number | null | undefined, currency = "USD"): string {
  if (amountMinor == null || !Number.isFinite(amountMinor)) return "—";
  const cur = normalizeCurrency(currency);
  const major = amountMinor / 100;
  try {
    const formatted = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
    return `${cur} ${formatted}`;
  } catch {
    return `${cur} ${major.toFixed(2)}`;
  }
}