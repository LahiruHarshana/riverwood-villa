import { MongoClient, type Db } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { ensureInventoryV2Indexes } from "@/lib/db/inventory-indexes";
import { ensureCalendarIndexes } from "@/lib/db/calendar-indexes";
import { ensureReservationIndexes } from "@/lib/db/reservation-indexes";
import { ensureDynamicPricingIndexes } from "@/lib/db/dynamic-pricing-indexes";
import { ensureRatePlanIndexes } from "@/lib/db/rate-plan-indexes";

const TEST_DB_PREFIX = "riverwood_test_inventory_";

export function assertSafeTestDatabaseName(name: string): void {
  if (!name.startsWith(TEST_DB_PREFIX)) {
    throw new Error(`Refusing unsafe test database name: ${name}`);
  }
  if (["riverwood-villa", "production", "prod"].includes(name)) {
    throw new Error(`Refusing application database name: ${name}`);
  }
}

export type TestMongo = {
  client: MongoClient;
  db: Db;
  dbName: string;
  stop: () => Promise<void>;
};

/**
 * Prefer in-memory replica set for transactions.
 * Falls back to MONGODB_TEST_URI if memory server cannot start.
 */
export async function createTestMongo(label = "suite"): Promise<TestMongo> {
  const dbName = `${TEST_DB_PREFIX}${label}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  assertSafeTestDatabaseName(dbName);

  const externalUri = process.env.MONGODB_TEST_URI;
  if (externalUri) {
    const client = new MongoClient(externalUri);
    await client.connect();
    const db = client.db(dbName);
    if (db.databaseName !== dbName) {
      await client.close();
      throw new Error(`Connected DB mismatch: expected ${dbName}, got ${db.databaseName}`);
    }
    await ensureInventoryV2Indexes(db);
    await ensureRatePlanIndexes(db);
    await ensureDynamicPricingIndexes(db);
    await ensureCalendarIndexes(db);
    await ensureReservationIndexes(db);
    return {
      client,
      db,
      dbName,
      stop: async () => {
        await db.dropDatabase();
        await client.close();
      },
    };
  }

  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  const uri = replSet.getUri();
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);
  await ensureInventoryV2Indexes(db);
  await ensureRatePlanIndexes(db);
  await ensureDynamicPricingIndexes(db);
  await ensureCalendarIndexes(db);
  await ensureReservationIndexes(db);

  return {
    client,
    db,
    dbName,
    stop: async () => {
      try {
        await db.dropDatabase();
      } catch {
        // ignore
      }
      await client.close();
      await replSet.stop();
    },
  };
}
