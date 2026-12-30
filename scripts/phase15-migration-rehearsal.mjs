#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { MongoClient, ObjectId } from "mongodb";
import { spawnSync } from "node:child_process";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dbName = `riverwood_test_inventory_phase15_migration_${Date.now()}`;
const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
const uri = replSet.getUri();
const client = new MongoClient(uri);
await client.connect();
const db = client.db(dbName);
const roomTypeId = new ObjectId();
const unitId = new ObjectId();
const bookingId = new ObjectId();
await db.collection("rooms").insertOne({ _id: roomTypeId, name: "Migration Room", slug: "migration-room" });
await db.collection("bookings").insertOne({
  _id: bookingId,
  roomId: roomTypeId.toString(),
  status: "confirmed",
  checkIn: "2027-07-01",
  checkOut: "2027-07-03",
});
await db.collection("roomUnits").insertOne({
  _id: unitId,
  roomTypeId,
  roomNumber: "M-01",
  normalizedRoomNumber: "m-01",
  operationalStatus: "in_service",
});
await db.collection("roomBlocks").insertMany(
  ["2027-07-01", "2027-07-02"].map((dateKey) => ({
    roomId: roomTypeId.toString(),
    bookingId: bookingId.toString(),
    bookingObjectId: bookingId,
    dateKey,
    active: true,
    status: "confirmed",
  }))
);
await client.close(true);

const mappingPath = path.join(root, ".tmp-phase15-mapping.json");
fs.writeFileSync(mappingPath, JSON.stringify({ roomTypeToUnitId: { [roomTypeId.toString()]: unitId.toString() } }, null, 2));

const dry = spawnSync(
  "node",
  ["scripts/inventory-migration-dry-run.mjs", "--uri", uri, "--db", dbName, "--mapping", mappingPath, "--dry-run"],
  { encoding: "utf8" }
);
const apply = spawnSync(
  "node",
  ["scripts/inventory-migration-dry-run.mjs", "--uri", uri, "--db", dbName, "--mapping", mappingPath, "--apply"],
  { encoding: "utf8" }
);

const verifyClient = new MongoClient(uri);
await verifyClient.connect();
const verifyDb = verifyClient.db(dbName);
const blocks = await verifyDb.collection("roomBlocks").countDocuments({ active: true });
const nights = await verifyDb.collection("inventoryNights").countDocuments({ active: true });
await verifyClient.close(true);
await replSet.stop();
fs.rmSync(mappingPath, { force: true });

const report = {
  database: dbName,
  dryRunExit: dry.status,
  applyExit: apply.status,
  dryRun: dry.stdout,
  apply: apply.stdout,
  legacyActiveBlocks: blocks,
  v2ActiveNights: nights,
  note: "Legacy roomBlocks and V2 inventoryNights are migration evidence only and are not summed as sellable capacity.",
};
fs.mkdirSync(path.join(root, "docs/riverwood-upgrade/phase-15"), { recursive: true });
fs.writeFileSync(path.join(root, "docs/riverwood-upgrade/phase-15/MIGRATION_REHEARSAL.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (dry.status !== 0 || apply.status !== 0 || blocks !== 2 || nights !== 2) process.exit(1);
