#!/usr/bin/env node
/**
 * Creates Inventory V2 indexes on the database pointed to by MONGODB_URI.
 * Refuses production-like database names unless INVENTORY_INDEX_SETUP_CONFIRM=approved.
 */
import { MongoClient } from "mongodb";

const COLLECTION = {
  inventoryNights: "inventoryNights",
  roomUnits: "roomUnits",
  reservationItems: "reservationItems",
  reservationEvents: "reservationEvents",
  villaConfigurations: "villaConfigurations",
  idempotencyKeys: "idempotencyKeys",
};

const INVENTORY_NIGHTS_UNIQUE_NAME = "uniq_active_unitId_dateKey";

async function ensureInventoryV2Indexes(db) {
  const inventory = db.collection(COLLECTION.inventoryNights);
  const units = db.collection(COLLECTION.roomUnits);
  const items = db.collection(COLLECTION.reservationItems);
  const events = db.collection(COLLECTION.reservationEvents);
  const villa = db.collection(COLLECTION.villaConfigurations);
  const idem = db.collection(COLLECTION.idempotencyKeys);

  await inventory.createIndex(
    { unitId: 1, dateKey: 1 },
    { unique: true, name: INVENTORY_NIGHTS_UNIQUE_NAME, partialFilterExpression: { active: true } }
  );
  await inventory.createIndex({ dateKey: 1, active: 1, roomTypeId: 1 });
  await inventory.createIndex({ reservationId: 1, active: 1 });
  await inventory.createIndex({ holdExpiresAt: 1, active: 1, allocationType: 1 });
  await inventory.createIndex({ allocationType: 1, dateKey: 1, active: 1 });
  await inventory.createIndex({ blockId: 1 });
  await units.createIndex({ normalizedRoomNumber: 1 }, { unique: true });
  await units.createIndex({ roomTypeId: 1, operationalStatus: 1 });
  await items.createIndex({ bookingId: 1 });
  await items.createIndex({ roomTypeId: 1 });
  await events.createIndex({ bookingId: 1, createdAt: -1 });
  await villa.createIndex({ enabled: 1 });
  await idem.createIndex({ key: 1 }, { unique: true });
  await idem.createIndex({ expiresAt: 1 });
}

async function verifyInventoryV2Indexes(db) {
  const indexes = await db.collection(COLLECTION.inventoryNights).indexes();
  const missing = [];
  const uniq = indexes.find((idx) => idx.name === INVENTORY_NIGHTS_UNIQUE_NAME);
  if (!uniq) missing.push(INVENTORY_NIGHTS_UNIQUE_NAME);
  const unitIndexes = await db.collection(COLLECTION.roomUnits).indexes();
  const hasNorm = unitIndexes.some((i) => i.key?.normalizedRoomNumber === 1 && i.unique);
  if (!hasNorm) missing.push("roomUnits.normalizedRoomNumber:unique");
  return { ok: missing.length === 0, missing };
}

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is required.");
  process.exit(1);
}

const dbName = process.env.MONGODB_DB || new URL(uri).pathname.replace(/^\//, "") || "riverwood_test_inventory_local";
const blocked = ["riverwood-villa", "production", "prod"];
if (blocked.includes(dbName) && process.env.INVENTORY_INDEX_SETUP_CONFIRM !== "approved") {
  console.error(
    `Refusing index setup on database "${dbName}". Set INVENTORY_INDEX_SETUP_CONFIRM=approved only after owner sign-off.`
  );
  process.exit(1);
}

const client = new MongoClient(uri);
await client.connect();
try {
  const db = client.db(dbName);
  console.log(`Applying V2 inventory indexes on ${dbName}...`);
  await ensureInventoryV2Indexes(db);
  const verification = await verifyInventoryV2Indexes(db);
  console.log(JSON.stringify(verification, null, 2));
  process.exitCode = verification.ok ? 0 : 1;
} finally {
  await client.close(true);
}
