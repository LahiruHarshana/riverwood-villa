import type { Db } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { isIsolatedRatePlanDatabase } from "@/lib/db/rate-plan-indexes";

export const RESTRICTION_SCOPE_INDEX = "idx_restrictions_scope_dates";
export const CALENDAR_BATCH_IDEMPOTENCY = "uniq_calendarBatches_idempotencyKey";

export async function ensureCalendarIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection(COLLECTION_NAMES.restrictions).createIndex(
      { roomTypeId: 1, villaConfigurationId: 1, ratePlanId: 1, startDate: 1, endDate: 1, lifecycleStatus: 1 },
      { name: RESTRICTION_SCOPE_INDEX }
    ),
    db.collection(COLLECTION_NAMES.restrictions).createIndex({ lifecycleStatus: 1, updatedAt: -1 }),
    db.collection(COLLECTION_NAMES.restrictionEvents).createIndex({ restrictionId: 1, createdAt: -1 }),
    db.collection(COLLECTION_NAMES.calendarBatches).createIndex(
      { idempotencyKey: 1 },
      { unique: true, sparse: true, name: CALENDAR_BATCH_IDEMPOTENCY }
    ),
    db.collection(COLLECTION_NAMES.calendarEvents).createIndex({ createdAt: -1 }),
    db.collection(COLLECTION_NAMES.calendarEvents).createIndex({ dateKey: 1, createdAt: -1 }),
  ]);
}

export async function ensureCalendarIndexesIfIsolated(db: Db): Promise<void> {
  if (!isIsolatedRatePlanDatabase(db.databaseName)) return;
  await ensureCalendarIndexes(db);
}
