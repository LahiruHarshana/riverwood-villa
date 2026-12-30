import type { Db } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { isIsolatedRatePlanDatabase } from "@/lib/db/rate-plan-indexes";

export async function ensureReservationIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection(COLLECTION_NAMES.bookings).createIndex({ bookingReference: 1 }, { sparse: true, name: "idx_bookings_reference" }),
    db.collection(COLLECTION_NAMES.bookings).createIndex({ source: 1, createdAt: -1 }, { name: "idx_bookings_source_created" }),
    db.collection(COLLECTION_NAMES.bookings).createIndex({ checkOut: 1, status: 1 }, { name: "idx_bookings_checkout_status" }),
    db.collection(COLLECTION_NAMES.bookings).createIndex({ status: 1, checkIn: 1, checkOut: 1 }, { name: "idx_bookings_timeline_range" }),
    db.collection(COLLECTION_NAMES.bookings).createIndex({ guestEmail: 1 }, { sparse: true, name: "idx_bookings_guest_email" }),
    db.collection(COLLECTION_NAMES.reservationEvents).createIndex(
      { idempotencyKey: 1 },
      { unique: true, sparse: true, name: "uniq_reservationEvents_idempotency" }
    ),
    db.collection(COLLECTION_NAMES.payments).createIndex({ bookingId: 1, recordedAt: -1 }, { name: "idx_payments_booking" }),
    db.collection(COLLECTION_NAMES.payments).createIndex(
      { reference: 1 },
      { unique: true, sparse: true, name: "uniq_payments_reference" }
    ),
    db.collection(COLLECTION_NAMES.payments).createIndex(
      { idempotencyKey: 1 },
      { unique: true, sparse: true, name: "uniq_payments_idempotency" }
    ),
    db.collection(COLLECTION_NAMES.payments).createIndex(
      { reversesPaymentId: 1 },
      { unique: true, sparse: true, name: "uniq_payments_reversal" }
    ),
    db.collection(COLLECTION_NAMES.notificationOutbox).createIndex(
      { bookingId: 1, createdAt: -1 },
      { name: "idx_notificationOutbox_booking" }
    ),
    db.collection(COLLECTION_NAMES.notificationOutbox).createIndex(
      { idempotencyKey: 1 },
      { unique: true, sparse: true, name: "uniq_notificationOutbox_idempotency" }
    ),
  ]);
}

export async function ensureReservationIndexesIfIsolated(db: Db): Promise<void> {
  if (!isIsolatedRatePlanDatabase(db.databaseName)) return;
  await ensureReservationIndexes(db);
}
