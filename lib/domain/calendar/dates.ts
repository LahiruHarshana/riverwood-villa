import { DomainError } from "@/lib/domain/errors";
import { CALENDAR_LIMITS, type CalendarView } from "@/lib/domain/calendar/types";
import { addUtcDays, parseStayDate, propertyLocalDateKey } from "@/lib/services/stay-dates";
import { weekdayForDateKey, WEEKDAY_LABELS } from "@/lib/domain/dynamic-pricing/dates";

export function calendarToday(timeZone: string): string {
  return propertyLocalDateKey(new Date(), timeZone);
}

export function daysForView(view: CalendarView, startDate: string): number {
  if (view === "month") {
    const start = parseStayDate(startDate);
    const year = start.getUTCFullYear();
    const month = start.getUTCMonth();
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Math.min(last, CALENDAR_LIMITS.maxDays);
  }
  return Number(view);
}

export function monthStart(dateKey: string): string {
  return `${dateKey.slice(0, 7)}-01`;
}

export function enumerateCalendarDates(startDate: string, days: number): string[] {
  parseStayDate(startDate);
  if (!Number.isInteger(days) || days < 1 || days > CALENDAR_LIMITS.maxDays) {
    throw new DomainError("VALIDATION_ERROR", `Calendar range must be between 1 and ${CALENDAR_LIMITS.maxDays} days.`);
  }
  return Array.from({ length: days }, (_, index) => addUtcDays(startDate, index));
}

export function shiftRange(startDate: string, days: number, direction: -1 | 1): string {
  return addUtcDays(startDate, days * direction);
}

export function describeDateHeader(dateKey: string, timeZone: string, today: string) {
  const weekday = weekdayForDateKey(dateKey, timeZone);
  return {
    dateKey,
    weekday,
    weekdayLabel: WEEKDAY_LABELS[weekday],
    weekend: weekday === 5 || weekday === 6,
    today: dateKey === today,
  };
}

export function normalizeDateSelection(dates: string[]): string[] {
  const unique = [...new Set(dates)];
  for (const date of unique) parseStayDate(date);
  return unique.sort();
}

export function datesBetweenInclusive(startDate: string, endDate: string): string[] {
  parseStayDate(startDate);
  parseStayDate(endDate);
  if (endDate < startDate) {
    throw new DomainError("VALIDATION_ERROR", "End date must be on or after the start date.");
  }
  const keys: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    keys.push(cursor);
    cursor = addUtcDays(cursor, 1);
    if (keys.length > CALENDAR_LIMITS.maxDays) {
      throw new DomainError("VALIDATION_ERROR", "Selected range exceeds the calendar bound.");
    }
  }
  return keys;
}
