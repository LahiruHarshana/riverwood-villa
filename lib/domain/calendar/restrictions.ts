import { DomainError } from "@/lib/domain/errors";
import type { CalendarRestrictionDocument, ResolvedRestriction } from "@/lib/domain/calendar/types";
import { enumerateNightKeys, parseStayDate } from "@/lib/services/stay-dates";

function covers(rule: CalendarRestrictionDocument, dateKey: string): boolean {
  return rule.lifecycleStatus === "active" && dateKey >= rule.startDate && dateKey <= rule.endDate;
}

function specificity(rule: CalendarRestrictionDocument): number {
  let score = 0;
  if (rule.roomTypeId || rule.villaConfigurationId) score += 2;
  if (rule.ratePlanId) score += 1;
  return score;
}

function matchesScope(
  rule: CalendarRestrictionDocument,
  scope: { roomTypeId?: string | null; villaConfigurationId?: string | null; ratePlanId?: string | null },
  mode: "stay" | "calendar" = "stay"
): boolean {
  if (rule.roomTypeId && rule.roomTypeId.toString() !== scope.roomTypeId) return false;
  if (rule.villaConfigurationId && rule.villaConfigurationId.toString() !== scope.villaConfigurationId) return false;
  if (rule.ratePlanId) {
    if (scope.ratePlanId) {
      if (rule.ratePlanId.toString() !== scope.ratePlanId) return false;
    } else if (mode !== "calendar") {
      return false;
    }
  }
  return true;
}

export function resolveRestrictionForDate(
  rules: CalendarRestrictionDocument[],
  dateKey: string,
  scope: { roomTypeId?: string | null; villaConfigurationId?: string | null; ratePlanId?: string | null },
  mode: "stay" | "calendar" = "stay"
): ResolvedRestriction {
  const matches = rules
    .filter((rule) => covers(rule, dateKey) && matchesScope(rule, scope, mode))
    .sort((a, b) => specificity(b) - specificity(a) || b.priority - a.priority || b.updatedAt.getTime() - a.updatedAt.getTime());

  if (!matches.length) {
    return {
      minStay: null,
      maxStay: null,
      closedToArrival: false,
      closedToDeparture: false,
      stopSell: false,
      source: "none",
      restrictionId: null,
      explanation: "No calendar restriction applies.",
    };
  }

  const winner = matches[0];
  const minStayValues = matches.map((rule) => rule.minStay).filter((value): value is number => value != null);
  const maxStayValues = matches.map((rule) => rule.maxStay).filter((value): value is number => value != null);
  const explicit = Boolean(
    (winner.ratePlanId && winner.ratePlanId.toString() === scope.ratePlanId) ||
      (winner.roomTypeId && winner.roomTypeId.toString() === scope.roomTypeId) ||
      (winner.villaConfigurationId && winner.villaConfigurationId.toString() === scope.villaConfigurationId)
  );
  return {
    minStay: minStayValues.length ? Math.max(...minStayValues) : null,
    maxStay: maxStayValues.length ? Math.min(...maxStayValues) : null,
    closedToArrival: matches.some((rule) => rule.closedToArrival),
    closedToDeparture: matches.some((rule) => rule.closedToDeparture),
    stopSell: matches.some((rule) => rule.stopSell),
    source: explicit && specificity(winner) > 0 ? "explicit" : "inherited",
    restrictionId: winner._id.toString(),
    explanation: explicit
      ? "Restriction is explicitly configured for this accommodation or rate plan. Overlapping rules are merged conservatively."
      : "Restriction is inherited from a broader calendar rule. Overlapping rules are merged conservatively.",
  };
}

export function validateRestrictionValues(input: {
  minStay: number | null;
  maxStay: number | null;
  globalMaxStayNights: number;
}) {
  if (input.minStay != null && (!Number.isInteger(input.minStay) || input.minStay < 1)) {
    throw new DomainError("VALIDATION_ERROR", "Minimum stay must be a positive integer.");
  }
  if (input.maxStay != null && (!Number.isInteger(input.maxStay) || input.maxStay < 1)) {
    throw new DomainError("VALIDATION_ERROR", "Maximum stay must be a positive integer.");
  }
  if (input.minStay != null && input.maxStay != null && input.minStay > input.maxStay) {
    throw new DomainError("VALIDATION_ERROR", "Minimum stay cannot exceed maximum stay.");
  }
  if (input.maxStay != null && input.maxStay > input.globalMaxStayNights) {
    throw new DomainError("VALIDATION_ERROR", `Maximum stay cannot exceed the global limit of ${input.globalMaxStayNights}.`);
  }
}

export function evaluateStayAgainstCalendarRestrictions(input: {
  checkIn: string;
  checkOut: string;
  rules: CalendarRestrictionDocument[];
  roomTypeId?: string | null;
  villaConfigurationId?: string | null;
  ratePlanId?: string | null;
  globalMaxStayNights: number;
}): { ok: boolean; reasons: string[]; nights: number; nightKeys: string[] } {
  const checkIn = parseStayDate(input.checkIn);
  const checkOut = parseStayDate(input.checkOut);
  const nightKeys = enumerateNightKeys(checkIn, checkOut);
  const nights = nightKeys.length;
  const reasons: string[] = [];
  const scope = {
    roomTypeId: input.roomTypeId,
    villaConfigurationId: input.villaConfigurationId,
    ratePlanId: input.ratePlanId,
  };

  if (nights > input.globalMaxStayNights) {
    reasons.push(`Stay exceeds the global maximum of ${input.globalMaxStayNights} nights.`);
  }

  const arrival = resolveRestrictionForDate(input.rules, input.checkIn, scope);
  const departure = resolveRestrictionForDate(input.rules, input.checkOut, scope);
  if (arrival.closedToArrival) reasons.push(`Closed to arrival on ${input.checkIn}.`);
  if (departure.closedToDeparture) reasons.push(`Closed to departure on ${input.checkOut}.`);

  let minStay: number | null = arrival.minStay;
  let maxStay: number | null = arrival.maxStay;
  for (const dateKey of nightKeys) {
    const resolved = resolveRestrictionForDate(input.rules, dateKey, scope);
    if (resolved.stopSell) reasons.push(`Stop sell applies to occupied night ${dateKey}.`);
    if (resolved.minStay != null) minStay = Math.max(minStay ?? 0, resolved.minStay);
    if (resolved.maxStay != null) maxStay = maxStay == null ? resolved.maxStay : Math.min(maxStay, resolved.maxStay);
  }
  if (minStay != null && nights < minStay) {
    reasons.push(`Minimum stay is ${minStay} night(s).`);
  }
  if (maxStay != null && nights > maxStay) {
    reasons.push(`Maximum stay is ${maxStay} night(s).`);
  }

  return { ok: reasons.length === 0, reasons, nights, nightKeys };
}
