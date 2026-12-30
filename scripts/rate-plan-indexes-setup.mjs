#!/usr/bin/env node
/**
 * Creates rate-plan indexes on an isolated database only.
 * Refuses production-like database names.
 */
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB_NAME || "";

if (!uri) {
  console.error("MONGODB_URI is required.");
  process.exit(1);
}
if (!dbName.startsWith("riverwood_test_")) {
  console.error("Refusing to create rate-plan indexes outside an isolated riverwood_test_* database.");
  process.exit(1);
}

const client = new MongoClient(uri);
await client.connect();
const db = client.db(dbName);
await Promise.all([
  db.collection("ratePlans").createIndex({ normalizedCode: 1 }, { unique: true, name: "uniq_ratePlans_normalizedCode" }),
  db.collection("ratePlans").createIndex({ lifecycleStatus: 1, displayOrder: 1, updatedAt: -1 }),
  db.collection("ratePlans").createIndex({ applicableRoomTypeIds: 1, lifecycleStatus: 1 }),
  db.collection("ratePlans").createIndex({ parentRatePlanId: 1 }),
  db.collection("ratePlans").createIndex({ updatedAt: -1 }),
  db.collection("ratePlans").createIndex({ appliesToEntireVilla: 1, villaConfigurationId: 1 }),
  db.collection("ratePlanEvents").createIndex({ ratePlanId: 1, createdAt: -1 }),
]);
console.log(`Rate plan indexes ensured on ${dbName}`);
await client.close();
