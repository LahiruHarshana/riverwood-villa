import { DomainError } from "@/lib/domain/errors";
import type { ReservationStatus } from "@/lib/domain/reservations/types";

const ALLOWED: Record<ReservationStatus, ReservationStatus[]> = {
  pending: ["confirmed", "declined", "expired", "cancelled"],
  confirmed: ["cancelled", "checked_in", "no_show"],
  declined: [],
  expired: [],
  cancelled: [],
  checked_in: ["checked_out"],
  checked_out: [],
  no_show: [],
};

export function assertValidTransition(from: ReservationStatus, to: ReservationStatus): void {
  if (from === to) return;
  const allowed = ALLOWED[from] || [];
  if (!allowed.includes(to)) {
    throw new DomainError(
      "INVALID_TRANSITION",
      `Cannot transition reservation from ${from} to ${to}.`,
      { details: { from, to, allowed } }
    );
  }
}

export function canTransition(from: ReservationStatus, to: ReservationStatus): boolean {
  try {
    assertValidTransition(from, to);
    return true;
  } catch {
    return false;
  }
}

export function statusesThatHoldInventory(): ReservationStatus[] {
  return ["pending", "confirmed", "checked_in"];
}

export function statusReleasesInventory(status: ReservationStatus): boolean {
  return ["declined", "expired", "cancelled", "no_show"].includes(status);
}
