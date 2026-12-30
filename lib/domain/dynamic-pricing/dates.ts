import { DomainError } from "@/lib/domain/errors";
import { parseStayDate, propertyLocalDateKey } from "@/lib/services/stay-dates";

export const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** Date keys are property-local calendar dates. Weekday is the calendar weekday of that key. */
export function weekdayForDateKey(dateKey: string, timeZone = "Asia/Colombo"): number {
  parseStayDate(dateKey);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(
    new Date(`${dateKey}T12:00:00.000Z`)
  );
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[weekday] ?? parseStayDate(dateKey).getUTCDay();
}

export function interpretStayDateKey(value: string, timeZone: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    parseStayDate(value);
    return value;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new DomainError("VALIDATION_ERROR", `Invalid stay date: ${value}.`);
  }
  return propertyLocalDateKey(parsed, timeZone);
}

export function dateKeysInclusive(startDate: string, endDate: string): string[] {
  const start = parseStayDate(startDate);
  const end = parseStayDate(endDate);
  if (end < start) {
    throw new DomainError("VALIDATION_ERROR", "End date must be on or after the start date.");
  }
  const keys: string[] = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    keys.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

export function inclusiveRangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function dateKeyInInclusiveRange(dateKey: string, startDate: string, endDate: string): boolean {
  return dateKey >= startDate && dateKey <= endDate;
}
