import type { Db } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";

export const RATE_PLAN_CODE_UNIQUE_NAME = "uniq_ratePlans_normalizedCode";

export function isIsolatedRatePlanDatabase(dbName: string): boolean {
  return dbName.startsWith("riverwood_test_");
}

/**
 * Additive rate-plan indexes. Call only against isolated test databases
 * or explicit non-production setup tooling. Do not run from production app traffic.
 */
export async function ensureRatePlanIndexes(db: Db): Promise<void> {
  const plans = db.collection(COLLECTION_NAMES.ratePlans);
  const events = db.collection(COLLECTION_NAMES.ratePlanEvents);

  await Promise.all([
    plans.createIndex({ normalizedCode: 1 }, { unique: true, name: RATE_PLAN_CODE_UNIQUE_NAME }),
    plans.createIndex({ lifecycleStatus: 1, displayOrder: 1, updatedAt: -1 }),
    plans.createIndex({ applicableRoomTypeIds: 1, lifecycleStatus: 1 }),
    plans.createIndex({ parentRatePlanId: 1 }),
    plans.createIndex({ updatedAt: -1 }),
    plans.createIndex({ appliesToEntireVilla: 1, villaConfigurationId: 1 }),
    events.createIndex({ ratePlanId: 1, createdAt: -1 }),
  ]);
}

export async function verifyRatePlanIndexes(db: Db): Promise<{ ok: boolean; missing: string[] }> {
  const missing: string[] = [];
  const exists = await db.listCollections({ name: COLLECTION_NAMES.ratePlans }, { nameOnly: true }).toArray();
  if (!exists.length) {
    return { ok: false, missing: [RATE_PLAN_CODE_UNIQUE_NAME] };
  }
  const indexes = await db.collection(COLLECTION_NAMES.ratePlans).indexes();
  const unique = indexes.find((idx) => idx.name === RATE_PLAN_CODE_UNIQUE_NAME);
  if (!unique?.unique) missing.push(RATE_PLAN_CODE_UNIQUE_NAME);
  return { ok: missing.length === 0, missing };
}

export async function ensureRatePlanIndexesIfIsolated(db: Db): Promise<void> {
  if (!isIsolatedRatePlanDatabase(db.databaseName)) return;
  await ensureRatePlanIndexes(db);
}
