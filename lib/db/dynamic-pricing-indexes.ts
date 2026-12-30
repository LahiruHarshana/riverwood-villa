import type { Db } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { isIsolatedRatePlanDatabase } from "@/lib/db/rate-plan-indexes";

export const SEASONAL_CODE_UNIQUE_NAME = "uniq_seasonalRates_normalizedCode";
export const DAILY_RATE_UNIQUE_NAME = "uniq_dailyRates_target_plan_date";
export const OCCUPANCY_TARGET_UNIQUE_NAME = "uniq_occupancyRules_target_plan";

export async function ensureDynamicPricingIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection(COLLECTION_NAMES.seasonalRates).createIndex(
      { normalizedCode: 1 },
      { unique: true, name: SEASONAL_CODE_UNIQUE_NAME }
    ),
    db.collection(COLLECTION_NAMES.seasonalRates).createIndex({ lifecycleStatus: 1, startDate: 1, endDate: 1, priority: -1 }),
    db.collection(COLLECTION_NAMES.seasonalRates).createIndex({ applicableRoomTypeIds: 1, lifecycleStatus: 1 }),
    db.collection(COLLECTION_NAMES.seasonalRateEvents).createIndex({ seasonalRateId: 1, createdAt: -1 }),
    db.collection(COLLECTION_NAMES.dailyRates).createIndex(
      { roomTypeId: 1, villaConfigurationId: 1, ratePlanId: 1, dateKey: 1 },
      { unique: true, name: DAILY_RATE_UNIQUE_NAME }
    ),
    db.collection(COLLECTION_NAMES.dailyRates).createIndex({ dateKey: 1, ratePlanId: 1 }),
    db.collection(COLLECTION_NAMES.dailyRateEvents).createIndex({ createdAt: -1 }),
    db.collection(COLLECTION_NAMES.weekendPricing).createIndex({ version: 1 }),
    db.collection(COLLECTION_NAMES.weekendPricingEvents).createIndex({ createdAt: -1 }),
    db.collection(COLLECTION_NAMES.occupancyRules).createIndex(
      { roomTypeId: 1, villaConfigurationId: 1, ratePlanId: 1 },
      { unique: true, name: OCCUPANCY_TARGET_UNIQUE_NAME }
    ),
    db.collection(COLLECTION_NAMES.occupancyRuleEvents).createIndex({ occupancyRuleId: 1, createdAt: -1 }),
  ]);
}

export async function verifyDynamicPricingIndexes(db: Db): Promise<{ ok: boolean; missing: string[] }> {
  const missing: string[] = [];
  const checks: Array<{ collection: string; name: string }> = [
    { collection: COLLECTION_NAMES.seasonalRates, name: SEASONAL_CODE_UNIQUE_NAME },
    { collection: COLLECTION_NAMES.dailyRates, name: DAILY_RATE_UNIQUE_NAME },
    { collection: COLLECTION_NAMES.occupancyRules, name: OCCUPANCY_TARGET_UNIQUE_NAME },
  ];
  for (const check of checks) {
    const exists = await db.listCollections({ name: check.collection }, { nameOnly: true }).toArray();
    if (!exists.length) {
      missing.push(check.name);
      continue;
    }
    const indexes = await db.collection(check.collection).indexes();
    const unique = indexes.find((idx) => idx.name === check.name);
    if (!unique?.unique) missing.push(check.name);
  }
  return { ok: missing.length === 0, missing };
}

export async function ensureDynamicPricingIndexesIfIsolated(db: Db): Promise<void> {
  if (!isIsolatedRatePlanDatabase(db.databaseName)) return;
  await ensureDynamicPricingIndexes(db);
}
