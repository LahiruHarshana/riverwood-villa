import { DomainError } from "@/lib/domain/errors";
import { dateKeyInInclusiveRange, inclusiveRangesOverlap } from "@/lib/domain/dynamic-pricing/dates";
import type { SeasonalRateDocument } from "@/lib/domain/dynamic-pricing/types";
import type { AccommodationTarget } from "@/lib/domain/rate-plans/types";

export function seasonAppliesToTarget(season: SeasonalRateDocument, target: AccommodationTarget): boolean {
  if (target.kind === "entire_villa") {
    if (!season.appliesToEntireVilla) return false;
    if (season.villaConfigurationId && season.villaConfigurationId.toString() !== target.villaConfigurationId) {
      return false;
    }
    return true;
  }
  if (!season.applicableRoomTypeIds.length) return false;
  return season.applicableRoomTypeIds.some((id) => id.toString() === target.roomTypeId);
}

export function seasonAppliesToPlan(season: SeasonalRateDocument, ratePlanId: string): boolean {
  if (!season.applicableRatePlanIds.length) return true;
  return season.applicableRatePlanIds.some((id) => id.toString() === ratePlanId);
}

export function seasonsShareScope(a: SeasonalRateDocument, b: SeasonalRateDocument): boolean {
  const villaOverlap =
    a.appliesToEntireVilla &&
    b.appliesToEntireVilla &&
    (!a.villaConfigurationId ||
      !b.villaConfigurationId ||
      a.villaConfigurationId.toString() === b.villaConfigurationId.toString());
  const roomOverlap = a.applicableRoomTypeIds.some((id) =>
    b.applicableRoomTypeIds.some((other) => other.toString() === id.toString())
  );
  if (!villaOverlap && !roomOverlap) return false;

  const aPlans = a.applicableRatePlanIds.map((id) => id.toString());
  const bPlans = b.applicableRatePlanIds.map((id) => id.toString());
  if (!aPlans.length || !bPlans.length) return true;
  return aPlans.some((id) => bPlans.includes(id));
}

export function seasonsOverlap(a: SeasonalRateDocument, b: SeasonalRateDocument): boolean {
  if (a._id && b._id && a._id.toString() === b._id.toString()) return false;
  if (!inclusiveRangesOverlap(a.startDate, a.endDate, b.startDate, b.endDate)) return false;
  return seasonsShareScope(a, b);
}

export function assertNoAmbiguousSeasonConflicts(
  candidate: SeasonalRateDocument,
  existing: SeasonalRateDocument[]
): void {
  if (candidate.lifecycleStatus !== "active") return;
  const conflicts = existing.filter(
    (season) =>
      season.lifecycleStatus === "active" &&
      seasonsOverlap(candidate, season) &&
      season.priority === candidate.priority
  );
  if (conflicts.length) {
    throw new DomainError(
      "CONFIGURATION_CONFLICT",
      `Season "${candidate.name}" overlaps "${conflicts[0].name}" at the same priority ${candidate.priority}. Equal-priority overlaps are rejected.`,
      { details: { conflictIds: conflicts.map((season) => season._id.toString()) } }
    );
  }
}

export function selectSeasonForNight(input: {
  seasons: SeasonalRateDocument[];
  dateKey: string;
  ratePlanId: string;
  target: AccommodationTarget;
}): SeasonalRateDocument | null {
  const matches = input.seasons.filter(
    (season) =>
      season.lifecycleStatus === "active" &&
      dateKeyInInclusiveRange(input.dateKey, season.startDate, season.endDate) &&
      seasonAppliesToTarget(season, input.target) &&
      seasonAppliesToPlan(season, input.ratePlanId)
  );
  if (!matches.length) return null;
  matches.sort((a, b) => b.priority - a.priority || a.normalizedCode.localeCompare(b.normalizedCode));
  const winner = matches[0];
  const tied = matches.filter((season) => season.priority === winner.priority);
  if (tied.length > 1) {
    throw new DomainError(
      "CONFIGURATION_CONFLICT",
      `Ambiguous seasonal rates on ${input.dateKey}: ${tied.map((season) => season.name).join(", ")} share priority ${winner.priority}.`
    );
  }
  return winner;
}
