import type { Db, MongoClient } from "mongodb";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { confirmPendingHold, expirePendingHolds } from "@/lib/services/inventory-allocation";

export function computeHoldExpiresAt(
  now: Date,
  pendingHoldDurationHours: number | null,
  pendingHoldEnabled: boolean,
  autoExpirePending: boolean
): Date | undefined {
  if (!pendingHoldEnabled) return undefined;
  if (!autoExpirePending) return undefined;
  if (pendingHoldDurationHours == null) return undefined;
  return new Date(now.getTime() + pendingHoldDurationHours * 60 * 60 * 1000);
}

export async function resolveHoldExpiryForNewBooking(db: Db, now: Date = new Date()): Promise<Date | undefined> {
  const settings = await getBookingSettings(db);
  return computeHoldExpiresAt(
    now,
    settings.pendingHoldDurationHours,
    settings.pendingHoldEnabled,
    settings.autoExpirePending
  );
}

export async function runPendingHoldExpiration(client: MongoClient, db: Db, now?: Date) {
  return expirePendingHolds(client, db, now);
}

export async function confirmHold(client: MongoClient, db: Db, reservationId: string) {
  return confirmPendingHold(client, db, reservationId);
}
