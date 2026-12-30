import { DomainError } from "@/lib/domain/errors";
import type { ReservationStatus } from "@/lib/domain/reservations/types";
import { addUtcDays, parseStayDate } from "@/lib/services/stay-dates";

export const TIMELINE_VIEWS = ["day", "week", "multiweek"] as const;
export type TimelineView = (typeof TIMELINE_VIEWS)[number];

export const TIMELINE_LIMITS = {
  maxDays: 31,
  defaultView: "multiweek" as TimelineView,
};

export const TIMELINE_HOLDING_STATUSES: ReservationStatus[] = ["pending", "confirmed", "checked_in"];

export type TimelineDisplayState =
  | "pending_hold"
  | "confirmed"
  | "checked_in"
  | "maintenance"
  | "owner_block"
  | "legacy_block"
  | "legacy_unassigned"
  | "unmapped"
  | "simulated";

export type TimelineBarKind = "reservation" | "hold" | "block";

export type TimelinePlacement = {
  nightKeys: string[];
  startIndex: number;
  span: number;
  visible: boolean;
  arrivalDate: string | null;
  departureDate: string | null;
};

export type PackableBar = {
  id: string;
  startIndex: number;
  span: number;
};

const STATUS_COLORS: Record<string, string> = {
  pending: "amber",
  pending_hold: "amber",
  confirmed: "blue",
  checked_in: "green",
  maintenance: "slate",
  owner_block: "violet",
  legacy_block: "slate",
  legacy_unassigned: "blue",
  unmapped: "rose",
  simulated: "cyan",
};

export function daysForTimelineView(view: TimelineView): number {
  if (view === "day") return 1;
  if (view === "week") return 7;
  return 14;
}

export function enumerateTimelineDates(startDate: string, days: number): string[] {
  parseStayDate(startDate);
  if (!Number.isInteger(days) || days < 1 || days > TIMELINE_LIMITS.maxDays) {
    throw new DomainError("VALIDATION_ERROR", `Timeline range must be between 1 and ${TIMELINE_LIMITS.maxDays} days.`);
  }
  return Array.from({ length: days }, (_, index) => addUtcDays(startDate, index));
}

export function checkoutExclusiveNightKeys(checkIn: string, checkOut: string): string[] {
  parseStayDate(checkIn);
  parseStayDate(checkOut);
  if (checkOut <= checkIn) {
    throw new DomainError("VALIDATION_ERROR", "Check-out must be after check-in.");
  }
  const keys: string[] = [];
  let cursor = checkIn;
  while (cursor < checkOut) {
    keys.push(cursor);
    cursor = addUtcDays(cursor, 1);
  }
  return keys;
}

export function placeStayOnTimeline(input: {
  checkIn: string;
  checkOut: string;
  dates: string[];
}): TimelinePlacement {
  const nightKeys = checkoutExclusiveNightKeys(input.checkIn, input.checkOut);
  const visibleNights = nightKeys.filter((key) => input.dates.includes(key));
  const startIndex = visibleNights.length ? input.dates.indexOf(visibleNights[0]) : -1;
  return {
    nightKeys,
    startIndex,
    span: visibleNights.length,
    visible: visibleNights.length > 0,
    arrivalDate: input.dates.includes(input.checkIn) ? input.checkIn : null,
    departureDate: input.dates.includes(input.checkOut) ? input.checkOut : null,
  };
}

export function barsOverlap(a: PackableBar, b: PackableBar): boolean {
  const aEnd = a.startIndex + a.span;
  const bEnd = b.startIndex + b.span;
  return a.startIndex < bEnd && b.startIndex < aEnd;
}

export function packOverlappingBars<T extends PackableBar>(bars: T[]): Array<T & { lane: number }> {
  const sorted = [...bars].sort((left, right) => left.startIndex - right.startIndex || right.span - left.span);
  const lanes: Array<Array<T & { lane: number }>> = [];
  const packed: Array<T & { lane: number }> = [];

  for (const bar of sorted) {
    let lane = 0;
    while (lanes[lane]?.some((placed) => barsOverlap(placed, bar))) {
      lane += 1;
    }
    const placed = { ...bar, lane };
    lanes[lane] = [...(lanes[lane] || []), placed];
    packed.push(placed);
  }

  return packed;
}

export function timelineStatusColor(state: string): string {
  return STATUS_COLORS[state] || "slate";
}

export function displayStateForReservation(status: string): TimelineDisplayState {
  if (status === "pending") return "pending_hold";
  if (status === "checked_in") return "checked_in";
  return "confirmed";
}

export function legacyRoomTypeLabel(roomName: string): string {
  return `${roomName} · Legacy room type · Physical unit not assigned`;
}

export function unmappedRoomTypeLabel(roomName: string): string {
  return `${roomName} · Unmapped · No physical units recorded`;
}

export function simulatedUnitLabel(roomNumber: string, roomName: string): string {
  return `${roomNumber} · ${roomName} · Simulated V2 unit`;
}

export function liveUnitLabel(roomNumber: string, roomName: string): string {
  return `${roomNumber} · ${roomName}`;
}

export function assignmentLabel(input: {
  inventoryV2Enabled: boolean;
  assignedUnitIds: string[];
  simulated?: boolean;
}): string {
  if (!input.inventoryV2Enabled) {
    return "Physical unit not assigned";
  }
  if (!input.assignedUnitIds.length) {
    return input.simulated ? "Simulated assignment missing" : "Physical unit not assigned";
  }
  return input.assignedUnitIds.join(", ");
}

export function rangeToken(input: {
  startDate: string;
  view: string;
  roomTypeId?: string;
  status?: string;
  source?: string;
  q?: string;
}): string {
  return [input.startDate, input.view, input.roomTypeId || "", input.status || "", input.source || "", input.q || ""].join("|");
}
