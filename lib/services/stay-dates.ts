import { DomainError } from "@/lib/domain/errors";

export const DEFAULT_MAX_STAY_NIGHTS = 30;
export const DEFAULT_PROPERTY_TIMEZONE = "Asia/Colombo";

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

/** Parse strict YYYY-MM-DD into a UTC calendar date (00:00:00.000Z). Rejects invalid calendar days. */
export function parseStayDate(value: string): Date {
  if (!DATE_KEY_RE.test(value)) {
    throw new DomainError("VALIDATION_ERROR", `Invalid date format: ${value}. Expected YYYY-MM-DD.`);
  }

  const [y, m, d] = value.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) {
    throw new DomainError("VALIDATION_ERROR", `Invalid calendar date: ${value}.`);
  }

  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Legacy-compatible parse used by existing APIs: accepts YYYY-MM-DD or ISO strings,
 * normalizes to UTC calendar midnight. Invalid → null (legacy behavior).
 */
export function parseStayDateLegacy(value: string): Date | null {
  try {
    if (DATE_KEY_RE.test(value)) {
      return parseStayDate(value);
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
  } catch {
    return null;
  }
}

export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function enumerateNightKeys(checkIn: Date, checkOut: Date): string[] {
  if (!(checkOut > checkIn)) {
    throw new DomainError("VALIDATION_ERROR", "Check-out must be after check-in.");
  }

  const keys: string[] = [];
  const cursor = new Date(checkIn);

  while (cursor < checkOut) {
    keys.push(dateKey(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return keys;
}

export function countNights(checkIn: Date, checkOut: Date): number {
  return enumerateNightKeys(checkIn, checkOut).length;
}

export function rangesOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date
): boolean {
  // Half-open [start, end)
  return aStart < bEnd && bStart < aEnd;
}

export type StayValidationOptions = {
  maxStayNights?: number;
  minStayNights?: number;
};

export function validateStayRange(
  checkInKey: string,
  checkOutKey: string,
  options: StayValidationOptions = {}
): { checkIn: Date; checkOut: Date; nightKeys: string[]; nights: number } {
  const checkIn = parseStayDate(checkInKey);
  const checkOut = parseStayDate(checkOutKey);

  if (!(checkOut > checkIn)) {
    throw new DomainError("VALIDATION_ERROR", "Check-out must be after check-in.");
  }

  const nightKeys = enumerateNightKeys(checkIn, checkOut);
  const nights = nightKeys.length;
  const minStay = options.minStayNights ?? 1;
  const maxStay = options.maxStayNights ?? DEFAULT_MAX_STAY_NIGHTS;

  if (nights < minStay) {
    throw new DomainError("VALIDATION_ERROR", `Stay length must be at least ${minStay} night(s).`);
  }
  if (nights > maxStay) {
    throw new DomainError("VALIDATION_ERROR", `Stay length must be between ${minStay} and ${maxStay} nights.`);
  }

  return { checkIn, checkOut, nightKeys, nights };
}

/**
 * Property-local "today" as YYYY-MM-DD using Intl for the given IANA timezone.
 * Date keys themselves remain UTC calendar keys for storage compatibility.
 */
export function propertyLocalDateKey(
  now: Date = new Date(),
  timeZone: string = DEFAULT_PROPERTY_TIMEZONE
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  if (!year || !month || !day) {
    throw new DomainError("VALIDATION_ERROR", "Unable to resolve property-local date.");
  }

  return `${year}-${month}-${day}`;
}

export function addUtcDays(dateKeyValue: string, days: number): string {
  const date = parseStayDate(dateKeyValue);
  date.setUTCDate(date.getUTCDate() + days);
  return dateKey(date);
}
