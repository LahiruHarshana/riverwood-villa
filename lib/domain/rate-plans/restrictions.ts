import { DomainError } from "@/lib/domain/errors";
import type { BookingRestrictions } from "@/lib/domain/rate-plans/types";
import { WEEKDAY_LABELS } from "@/lib/domain/rate-plans/types";
import {
  addUtcDays,
  countNights,
  parseStayDate,
  validateStayRange,
} from "@/lib/services/stay-dates";

export type RestrictionIssue = { field: string; message: string };

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDateKey(value: string | null | undefined): value is string {
  return Boolean(value && DATE_KEY_RE.test(value));
}

export function validateRestrictionConfig(
  restrictions: BookingRestrictions,
  globalMaxStayNights: number
): RestrictionIssue[] {
  const issues: RestrictionIssue[] = [];

  if (restrictions.minNights != null && (!Number.isInteger(restrictions.minNights) || restrictions.minNights < 1)) {
    issues.push({ field: "minNights", message: "Minimum nights must be a positive integer." });
  }
  if (restrictions.maxNights != null && (!Number.isInteger(restrictions.maxNights) || restrictions.maxNights < 1)) {
    issues.push({ field: "maxNights", message: "Maximum nights must be a positive integer." });
  }
  if (
    restrictions.minNights != null &&
    restrictions.maxNights != null &&
    restrictions.minNights > restrictions.maxNights
  ) {
    issues.push({ field: "minNights", message: "Minimum nights cannot be greater than maximum nights." });
  }
  if (restrictions.maxNights != null && restrictions.maxNights > globalMaxStayNights) {
    issues.push({
      field: "maxNights",
      message: `Maximum nights cannot exceed the property limit of ${globalMaxStayNights}.`,
    });
  }
  if (
    restrictions.minAdvanceDays != null &&
    (!Number.isInteger(restrictions.minAdvanceDays) || restrictions.minAdvanceDays < 0)
  ) {
    issues.push({ field: "minAdvanceDays", message: "Minimum advance booking days cannot be negative." });
  }
  if (
    restrictions.maxAdvanceDays != null &&
    (!Number.isInteger(restrictions.maxAdvanceDays) || restrictions.maxAdvanceDays < 0)
  ) {
    issues.push({ field: "maxAdvanceDays", message: "Maximum advance booking days cannot be negative." });
  }
  if (
    restrictions.minAdvanceDays != null &&
    restrictions.maxAdvanceDays != null &&
    restrictions.minAdvanceDays > restrictions.maxAdvanceDays
  ) {
    issues.push({
      field: "minAdvanceDays",
      message: "Minimum advance booking days cannot exceed maximum advance booking days.",
    });
  }

  for (const [field, days] of [
    ["arrivalWeekdays", restrictions.arrivalWeekdays],
    ["departureWeekdays", restrictions.departureWeekdays],
  ] as const) {
    if (days == null) continue;
    if (!Array.isArray(days) || days.length === 0) {
      issues.push({ field, message: "Allowed weekday selections cannot be empty." });
      continue;
    }
    if (days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
      issues.push({ field, message: "Weekdays must be integers from 0 (Sunday) to 6 (Saturday)." });
    }
  }

  const pairs: Array<[string, string | null, string | null]> = [
    ["sale", restrictions.saleStartDate, restrictions.saleEndDate],
    ["stay", restrictions.stayStartDate, restrictions.stayEndDate],
  ];
  for (const [label, start, end] of pairs) {
    if (start && !isDateKey(start)) issues.push({ field: `${label}StartDate`, message: `Invalid ${label} start date.` });
    if (end && !isDateKey(end)) issues.push({ field: `${label}EndDate`, message: `Invalid ${label} end date.` });
    if (isDateKey(start) && isDateKey(end) && start > end) {
      issues.push({ field: `${label}StartDate`, message: `${label} start date cannot be after the end date.` });
    }
  }

  return issues;
}

export function weekdayUtc(dateKey: string): number {
  return parseStayDate(dateKey).getUTCDay();
}

export function daysBetween(fromKey: string, toKey: string): number {
  const from = parseStayDate(fromKey).getTime();
  const to = parseStayDate(toKey).getTime();
  return Math.round((to - from) / 86_400_000);
}

export type EligibilityInput = {
  checkIn: string;
  checkOut: string;
  bookingDate: string;
  globalMaxStayNights: number;
  globalMinStayNights: number;
};

export type EligibilityResult = {
  eligible: boolean;
  reasons: string[];
  nights: number;
  nightKeys: string[];
};

export function evaluateRatePlanEligibility(
  restrictions: BookingRestrictions,
  input: EligibilityInput
): EligibilityResult {
  const reasons: string[] = [];
  let nights = 0;
  let nightKeys: string[] = [];

  try {
    const stay = validateStayRange(input.checkIn, input.checkOut, {
      minStayNights: 1,
      maxStayNights: input.globalMaxStayNights,
    });
    nights = stay.nights;
    nightKeys = stay.nightKeys;
  } catch (error) {
    return {
      eligible: false,
      reasons: [error instanceof Error ? error.message : "Invalid stay dates."],
      nights: 0,
      nightKeys: [],
    };
  }

  const minNights = restrictions.minNights ?? input.globalMinStayNights;
  const maxNights = restrictions.maxNights ?? input.globalMaxStayNights;
  if (nights < minNights) {
    reasons.push(`Minimum stay is ${minNights} night${minNights === 1 ? "" : "s"}.`);
  }
  if (nights > maxNights) {
    reasons.push(`Maximum stay is ${maxNights} night${maxNights === 1 ? "" : "s"}.`);
  }

  const advanceDays = daysBetween(input.bookingDate, input.checkIn);
  if (advanceDays < 0) {
    reasons.push("Check-in cannot be before the booking date.");
  }
  if (restrictions.minAdvanceDays != null && advanceDays < restrictions.minAdvanceDays) {
    reasons.push(`This plan requires booking at least ${restrictions.minAdvanceDays} days before arrival.`);
  }
  if (restrictions.maxAdvanceDays != null && advanceDays > restrictions.maxAdvanceDays) {
    reasons.push(`This plan can only be booked up to ${restrictions.maxAdvanceDays} days before arrival.`);
  }

  if (restrictions.saleStartDate && input.bookingDate < restrictions.saleStartDate) {
    reasons.push(`Sales for this plan start on ${restrictions.saleStartDate}.`);
  }
  if (restrictions.saleEndDate && input.bookingDate > restrictions.saleEndDate) {
    reasons.push(`Sales for this plan ended on ${restrictions.saleEndDate}.`);
  }

  if (restrictions.stayStartDate) {
    const firstNight = nightKeys[0];
    if (firstNight && firstNight < restrictions.stayStartDate) {
      reasons.push(`Stay nights must start on or after ${restrictions.stayStartDate}.`);
    }
  }
  if (restrictions.stayEndDate) {
    const lastNight = nightKeys[nightKeys.length - 1];
    if (lastNight && lastNight > restrictions.stayEndDate) {
      reasons.push(`Occupied nights must end on or before ${restrictions.stayEndDate}.`);
    }
  }

  const arrivalDay = weekdayUtc(input.checkIn);
  if (restrictions.arrivalWeekdays && !restrictions.arrivalWeekdays.includes(arrivalDay)) {
    reasons.push(`Arrival is not allowed on ${WEEKDAY_LABELS[arrivalDay]}.`);
  }
  const departureDay = weekdayUtc(input.checkOut);
  if (restrictions.departureWeekdays && !restrictions.departureWeekdays.includes(departureDay)) {
    reasons.push(`Departure is not allowed on ${WEEKDAY_LABELS[departureDay]}.`);
  }

  return { eligible: reasons.length === 0, reasons, nights, nightKeys };
}

export function assertRestrictionConfig(restrictions: BookingRestrictions, globalMaxStayNights: number): void {
  const issues = validateRestrictionConfig(restrictions, globalMaxStayNights);
  if (issues.length) {
    throw new DomainError("VALIDATION_ERROR", issues[0].message, { details: { issues } });
  }
}

export function occupiedNightKeys(checkIn: string, checkOut: string): string[] {
  return validateStayRange(checkIn, checkOut, { minStayNights: 1, maxStayNights: 366 }).nightKeys;
}

export function checkoutExclusiveNightCount(checkIn: string, checkOut: string): number {
  return countNights(parseStayDate(checkIn), parseStayDate(checkOut));
}

export function addDaysKey(dateKey: string, days: number): string {
  return addUtcDays(dateKey, days);
}
