#!/usr/bin/env node
/**
 * Phase 16A isolated backup-restore and migration rehearsal.
 * Uses only an in-memory replica set. Never reads MONGODB_URI.
 * Never targets production, never deploys, never changes feature flags.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { MongoClient, ObjectId } from "mongodb";
import { EJSON } from "bson";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const stamp = Date.now();
const sourceDbName = `riverwood_test_inventory_phase16a_source_${stamp}`;
const restoredDbName = `riverwood_test_inventory_phase16a_restored_${stamp}`;
const COLLECTIONS = ["rooms", "bookings", "roomBlocks", "analytics", "roomUnits", "bookingSettings"];

function assertIsolatedName(name) {
  if (!name.startsWith("riverwood_test_inventory_")) {
    throw new Error(`Refusing non-isolated database name: ${name}`);
  }
}

function runNode(args, env = {}) {
  return spawnSync("node", args, {
    encoding: "utf8",
    cwd: root,
    timeout: 30000,
    env: { ...process.env, ...env, MONGODB_URI: env.MONGODB_URI ?? process.env.PHASE16A_ISOLATED_URI },
  });
}

function logStep(message) {
  console.error(`[phase16a] ${message}`);
}

function parseJson(stdout) {
  try {
    return JSON.parse(stdout);
  } catch {
    return { parseError: true, stdout };
  }
}

async function dumpCollections(db, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const counts = {};
  for (const name of COLLECTIONS) {
    const docs = await db.collection(name).find({}).toArray();
    counts[name] = docs.length;
    fs.writeFileSync(path.join(dir, `${name}.json`), EJSON.stringify(docs, { relaxed: false }));
  }
  return counts;
}

async function restoreCollections(db, dir) {
  const counts = {};
  for (const name of COLLECTIONS) {
    const docs = EJSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), "utf8"));
    if (docs.length) await db.collection(name).insertMany(docs);
    counts[name] = await db.collection(name).countDocuments();
  }
  return counts;
}

async function verifyInventoryIndexes(db) {
  const missing = [];
  const nightIndexes = await db.collection("inventoryNights").indexes().catch(() => []);
  const uniq = nightIndexes.find((idx) => idx.name === "uniq_active_unitId_dateKey");
  if (!uniq?.unique) missing.push("uniq_active_unitId_dateKey");
  const unitIndexes = await db.collection("roomUnits").indexes().catch(() => []);
  const hasNorm = unitIndexes.some((idx) => idx.key?.normalizedRoomNumber === 1 && idx.unique);
  if (!hasNorm) missing.push("roomUnits.normalizedRoomNumber:unique");
  return { ok: missing.length === 0, missing };
}

async function extraReconciliation(db, mapping) {
  const blocks = await db.collection("roomBlocks").find({ active: { $ne: false } }).toArray();
  const rooms = await db.collection("rooms").find({}).project({ _id: 1 }).toArray();
  const bookings = await db.collection("bookings").find({}).project({ _id: 1 }).toArray();
  const units = await db.collection("roomUnits").find({}).toArray();
  const nights = await db.collection("inventoryNights").find({ active: true }).toArray();
  const roomIds = new Set(rooms.map((row) => String(row._id)));
  const bookingIds = new Set(bookings.map((row) => String(row._id)));
  const unitById = new Map(units.map((unit) => [String(unit._id), unit]));

  const missing = [];
  const ambiguous = [];
  const orphans = [];
  const conflicts = [];
  const proposed = new Map();

  for (const block of blocks) {
    const roomTypeId = String(block.roomId || "");
    const bookingId = String(block.bookingObjectId || block.bookingId || "");
    if (!roomIds.has(roomTypeId) || (bookingId && !bookingIds.has(bookingId))) {
      orphans.push({
        roomTypeId,
        bookingId,
        dateKey: block.dateKey,
        reason: !roomIds.has(roomTypeId) ? "missing_room_type" : "missing_booking",
      });
    }

    const mapped = mapping.roomTypeToUnitId[roomTypeId];
    if (!mapped) {
      missing.push({ roomTypeId, dateKey: block.dateKey, bookingId });
      continue;
    }
    if (Array.isArray(mapped)) {
      ambiguous.push({ roomTypeId, unitIds: mapped, dateKey: block.dateKey });
      continue;
    }
    if (!unitById.has(String(mapped))) {
      missing.push({ roomTypeId, unitId: mapped, dateKey: block.dateKey, reason: "missing_unit" });
      continue;
    }

    const key = `${mapped}:${block.dateKey}`;
    const existing = proposed.get(key) || [];
    existing.push({ bookingId, roomTypeId, dateKey: block.dateKey });
    proposed.set(key, existing);
  }

  for (const [key, rows] of proposed) {
    if (rows.length > 1) {
      conflicts.push({ key, reason: "multiple_legacy_blocks_map_to_same_unit_night", rows });
    }
  }

  for (const night of nights) {
    const key = `${String(night.unitId)}:${night.dateKey}`;
    const mappedRows = proposed.get(key) || [];
    const reservationId = night.reservationId ? String(night.reservationId) : "";
    if (mappedRows.length && mappedRows.every((row) => row.bookingId !== reservationId)) {
      conflicts.push({
        key,
        reason: "existing_inventory_night_owned_by_another_reservation",
        reservationId,
      });
    }
  }

  return {
    activeLegacyBlocks: blocks.length,
    activeInventoryNights: nights.length,
    missing,
    ambiguous,
    orphans,
    conflicts,
    stop:
      missing.length > 0 ||
      ambiguous.length > 0 ||
      orphans.length > 0 ||
      conflicts.length > 0,
  };
}

async function seedSource(db) {
  const roomA = new ObjectId();
  const roomB = new ObjectId();
  const unitA = new ObjectId();
  const unitB = new ObjectId();
  const bookingA = new ObjectId();
  const bookingB = new ObjectId();

  await db.collection("rooms").insertMany([
    { _id: roomA, name: "Synthetic Room A", slug: "synthetic-room-a", pricePerNight: 100, status: "active" },
    { _id: roomB, name: "Synthetic Room B", slug: "synthetic-room-b", pricePerNight: 120, status: "active" },
  ]);
  await db.collection("roomUnits").insertMany([
    {
      _id: unitA,
      roomTypeId: roomA,
      roomNumber: "SYN-A1",
      normalizedRoomNumber: "syn-a1",
      operationalStatus: "in_service",
    },
    {
      _id: unitB,
      roomTypeId: roomB,
      roomNumber: "SYN-B1",
      normalizedRoomNumber: "syn-b1",
      operationalStatus: "in_service",
    },
  ]);
  await db.collection("bookings").insertMany([
    {
      _id: bookingA,
      roomId: roomA.toString(),
      status: "confirmed",
      checkIn: "2027-08-01",
      checkOut: "2027-08-03",
      total: 200,
    },
    {
      _id: bookingB,
      roomId: roomB.toString(),
      status: "pending",
      checkIn: "2027-08-04",
      checkOut: "2027-08-05",
      total: 120,
    },
  ]);
  await db.collection("roomBlocks").insertMany([
    {
      roomId: roomA.toString(),
      bookingId: bookingA.toString(),
      bookingObjectId: bookingA,
      dateKey: "2027-08-01",
      active: true,
      status: "confirmed",
    },
    {
      roomId: roomA.toString(),
      bookingId: bookingA.toString(),
      bookingObjectId: bookingA,
      dateKey: "2027-08-02",
      active: true,
      status: "confirmed",
    },
    {
      roomId: roomB.toString(),
      bookingId: bookingB.toString(),
      bookingObjectId: bookingB,
      dateKey: "2027-08-04",
      active: true,
      status: "pending",
    },
  ]);
  await db.collection("analytics").insertOne({ type: "synthetic_page_view", createdAt: new Date() });
  await db.collection("bookingSettings").insertOne({
    _id: "default",
    physicalMappingApproved: false,
    inventoryMigrationReconciled: false,
    pendingHoldDurationHours: null,
  });

  return {
    roomA: roomA.toString(),
    roomB: roomB.toString(),
    unitA: unitA.toString(),
    unitB: unitB.toString(),
    bookingA: bookingA.toString(),
    bookingB: bookingB.toString(),
  };
}

async function cloneRestored(client, fromName, toName) {
  assertIsolatedName(toName);
  const from = client.db(fromName);
  const to = client.db(toName);
  for (const name of COLLECTIONS) {
    const docs = await from.collection(name).find({}).toArray();
    if (docs.length) await to.collection(name).insertMany(docs);
  }
  const nights = await from.collection("inventoryNights").find({}).toArray();
  if (nights.length) await to.collection("inventoryNights").insertMany(nights);
}

function writeMapping(file, mapping) {
  fs.writeFileSync(file, JSON.stringify({ roomTypeToUnitId: mapping }, null, 2));
}

function runMigration(uri, dbName, mappingPath, apply) {
  const args = [
    "scripts/inventory-migration-dry-run.mjs",
    "--uri",
    uri,
    "--db",
    dbName,
    "--mapping",
    mappingPath,
    apply ? "--apply" : "--dry-run",
  ];
  return spawnSync("node", args, { encoding: "utf8", cwd: root, timeout: 30000 });
}

async function main() {
  if (process.env.MONGODB_URI && !String(process.env.MONGODB_URI).includes("127.0.0.1") && process.env.PHASE16A_ALLOW_HOST_URI !== "1") {
    // The rehearsal ignores host MONGODB_URI and still uses memory server.
  }

  const workDir = fs.mkdtempSync(path.join(root, ".tmp-phase16a-"));
  const backupDir = path.join(workDir, "backup");
  const mappingDir = path.join(workDir, "mapping");
  fs.mkdirSync(mappingDir, { recursive: true });

  let replSet;
  let client;
  try {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  const uri = replSet.getUri();
  process.env.PHASE16A_ISOLATED_URI = uri;

  client = new MongoClient(uri);
  await client.connect();
  assertIsolatedName(sourceDbName);
  assertIsolatedName(restoredDbName);

  logStep("seeding synthetic source database");
  const ids = await seedSource(client.db(sourceDbName));
  logStep("dumping synthetic backup");
  const sourceCounts = await dumpCollections(client.db(sourceDbName), backupDir);
  logStep("restoring synthetic backup");
  const restoredCounts = await restoreCollections(client.db(restoredDbName), backupDir);

  const countMatch = COLLECTIONS.every((name) => sourceCounts[name] === restoredCounts[name]);

  await client.close();
  logStep("creating inventory indexes on restored copy");
  const indexSetup = spawnSync("node", ["scripts/inventory-indexes-setup.mjs"], {
    encoding: "utf8",
    cwd: root,
    timeout: 8000,
    env: {
      ...process.env,
      MONGODB_URI: uri,
      MONGODB_DB: restoredDbName,
      INVENTORY_INDEX_SETUP_CONFIRM: "",
    },
  });
  await client.connect();
  const indexVerification = await verifyInventoryIndexes(client.db(restoredDbName));
  logStep(`independent index verification ok=${indexVerification.ok}`);

  const completeMappingPath = path.join(mappingDir, "complete.json");
  writeMapping(completeMappingPath, {
    [ids.roomA]: ids.unitA,
    [ids.roomB]: ids.unitB,
  });

  logStep("running migration dry-run on restored copy");
  const dry = runMigration(uri, restoredDbName, completeMappingPath, false);
  const dryReport = parseJson(dry.stdout);
  const extraBeforeApply = await extraReconciliation(client.db(restoredDbName), {
    roomTypeToUnitId: { [ids.roomA]: ids.unitA, [ids.roomB]: ids.unitB },
  });

  let apply = { status: null, stdout: "", stderr: "skipped" };
  let applyReport = null;
  let afterApply = null;
  if (dry.status === 0 && !extraBeforeApply.stop) {
    logStep("applying migration on restored copy");
    apply = runMigration(uri, restoredDbName, completeMappingPath, true);
    applyReport = parseJson(apply.stdout);
    afterApply = {
      legacyActiveBlocks: await client.db(restoredDbName).collection("roomBlocks").countDocuments({ active: { $ne: false } }),
      v2ActiveNights: await client.db(restoredDbName).collection("inventoryNights").countDocuments({ active: true }),
    };
  }

  const missingDb = `riverwood_test_inventory_phase16a_missing_${stamp}`;
  await cloneRestored(client, restoredDbName, missingDb);
  await client.db(missingDb).collection("inventoryNights").deleteMany({});
  const missingMappingPath = path.join(mappingDir, "missing.json");
  writeMapping(missingMappingPath, { [ids.roomA]: ids.unitA });
  const missingDry = runMigration(uri, missingDb, missingMappingPath, false);
  const missingExtra = await extraReconciliation(client.db(missingDb), {
    roomTypeToUnitId: { [ids.roomA]: ids.unitA },
  });

  const ambiguousDb = `riverwood_test_inventory_phase16a_ambiguous_${stamp}`;
  await cloneRestored(client, restoredDbName, ambiguousDb);
  await client.db(ambiguousDb).collection("inventoryNights").deleteMany({});
  const ambiguousMappingPath = path.join(mappingDir, "ambiguous.json");
  writeMapping(ambiguousMappingPath, {
    [ids.roomA]: [ids.unitA, ids.unitB],
    [ids.roomB]: ids.unitB,
  });
  const ambiguousDry = runMigration(uri, ambiguousDb, ambiguousMappingPath, false);
  const ambiguousExtra = await extraReconciliation(client.db(ambiguousDb), {
    roomTypeToUnitId: { [ids.roomA]: [ids.unitA, ids.unitB], [ids.roomB]: ids.unitB },
  });

  const orphanDb = `riverwood_test_inventory_phase16a_orphan_${stamp}`;
  await cloneRestored(client, restoredDbName, orphanDb);
  await client.db(orphanDb).collection("inventoryNights").deleteMany({});
  const orphanBookingId = new ObjectId();
  await client.db(orphanDb).collection("roomBlocks").insertOne({
    roomId: ids.roomA,
    bookingId: orphanBookingId.toString(),
    bookingObjectId: orphanBookingId,
    dateKey: "2027-08-10",
    active: true,
    status: "confirmed",
  });
  const orphanDry = runMigration(uri, orphanDb, completeMappingPath, false);
  const orphanExtra = await extraReconciliation(client.db(orphanDb), {
    roomTypeToUnitId: { [ids.roomA]: ids.unitA, [ids.roomB]: ids.unitB },
  });

  const conflictDb = `riverwood_test_inventory_phase16a_conflict_${stamp}`;
  await cloneRestored(client, restoredDbName, conflictDb);
  await client.db(conflictDb).collection("inventoryNights").deleteMany({});
  const conflictBookingId = new ObjectId();
  await client.db(conflictDb).collection("bookings").insertOne({
    _id: conflictBookingId,
    roomId: ids.roomA,
    status: "confirmed",
    checkIn: "2027-08-01",
    checkOut: "2027-08-02",
  });
  await client.db(conflictDb).collection("roomBlocks").insertOne({
    roomId: ids.roomA,
    bookingId: conflictBookingId.toString(),
    bookingObjectId: conflictBookingId,
    dateKey: "2027-08-01",
    active: true,
    status: "confirmed",
  });
  const conflictDry = runMigration(uri, conflictDb, completeMappingPath, false);
  const conflictExtra = await extraReconciliation(client.db(conflictDb), {
    roomTypeToUnitId: { [ids.roomA]: ids.unitA, [ids.roomB]: ids.unitB },
  });
  await client.close();
  spawnSync("node", ["scripts/inventory-indexes-setup.mjs"], {
    encoding: "utf8",
    cwd: root,
    timeout: 8000,
    env: {
      ...process.env,
      MONGODB_URI: uri,
      MONGODB_DB: conflictDb,
      INVENTORY_INDEX_SETUP_CONFIRM: "",
    },
  });
  await client.connect();
  const conflictApply = runMigration(uri, conflictDb, completeMappingPath, true);
  const conflictAfter = {
    legacyActiveBlocks: await client.db(conflictDb).collection("roomBlocks").countDocuments({ active: { $ne: false } }),
    v2ActiveNights: await client.db(conflictDb).collection("inventoryNights").countDocuments({ active: true }),
    applyExit: conflictApply.status,
    applyReport: parseJson(conflictApply.stdout),
  };

  const refuseAppDb = spawnSync(
    "node",
    [
      "scripts/inventory-migration-dry-run.mjs",
      "--uri",
      uri,
      "--db",
      "riverwood-villa",
      "--mapping",
      completeMappingPath,
      "--dry-run",
    ],
    { encoding: "utf8", cwd: root, timeout: 15000 }
  );
  const refuseIndexes = spawnSync("node", ["scripts/inventory-indexes-setup.mjs"], {
    encoding: "utf8",
    cwd: root,
    timeout: 15000,
    env: { ...process.env, MONGODB_URI: uri, MONGODB_DB: "riverwood-villa" },
  });
  const incompleteNpmDryRun = spawnSync("npm", ["run", "inventory:migrate:dry-run"], {
    encoding: "utf8",
    cwd: root,
    timeout: 20000,
    env: { ...process.env, MONGODB_URI: uri, MONGODB_TEST_URI: uri },
  });

  const stopCases = {
    missing: {
      dryRunExit: missingDry.status,
      dryRun: parseJson(missingDry.stdout),
      extra: missingExtra,
      stopped: missingDry.status === 2 && missingExtra.stop,
    },
    ambiguous: {
      dryRunExit: ambiguousDry.status,
      dryRun: parseJson(ambiguousDry.stdout),
      extra: ambiguousExtra,
      stopped: ambiguousDry.status === 2 && ambiguousExtra.stop,
    },
    orphan: {
      dryRunExit: orphanDry.status,
      dryRun: parseJson(orphanDry.stdout),
      extra: orphanExtra,
      dryRunMissedOrphan: (parseJson(orphanDry.stdout).orphans || []).length === 0,
      stopped: orphanExtra.stop && orphanExtra.orphans.length > 0,
    },
    conflict: {
      dryRunExit: conflictDry.status,
      dryRun: parseJson(conflictDry.stdout),
      extra: conflictExtra,
      dryRunMissedConflict: (parseJson(conflictDry.stdout).conflicts || []).length === 0,
      apply: conflictAfter,
      silentCollapse:
        conflictAfter.applyExit === 0 &&
        conflictAfter.v2ActiveNights < conflictAfter.legacyActiveBlocks,
      stopped: conflictExtra.stop && conflictExtra.conflicts.length > 0,
    },
  };

  const report = {
    productionConnected: false,
    isolatedUriHost: "in-memory-replica-set",
    sourceDatabase: sourceDbName,
    restoredDatabase: restoredDbName,
    backupRestore: {
      sourceCounts,
      restoredCounts,
      countMatch,
    },
    indexSetup: {
      exit: indexSetup.status,
      timedOut: indexSetup.error?.code === "ETIMEDOUT" || indexSetup.signal === "SIGTERM",
      stdout: indexSetup.stdout,
      stderr: indexSetup.stderr,
      independentVerification: indexVerification,
      note: "The setup script can create indexes and then hang on client.close() against a replica set. Operators must verify indexes independently and must not treat a hung process as success or as a failed create.",
    },
    happyPath: {
      dryRunExit: dry.status,
      dryRun: dryReport,
      extraBeforeApply,
      applyExit: apply.status,
      apply: applyReport,
      afterApply,
      countsEqualAsEvidenceOnly:
        afterApply != null && afterApply.legacyActiveBlocks === afterApply.v2ActiveNights,
    },
    stopCases,
    safetyChecks: {
      migrationRefusedRiverwoodVilla: refuseAppDb.status !== 0,
      migrationRefuseOutput: (refuseAppDb.stderr || refuseAppDb.stdout).trim(),
      indexSetupRefusedRiverwoodVilla: refuseIndexes.status !== 0,
      indexRefuseOutput: (refuseIndexes.stderr || refuseIndexes.stdout).trim(),
      npmDryRunIncompleteWithoutArgs: incompleteNpmDryRun.status !== 0,
      npmDryRunOutput: (incompleteNpmDryRun.stderr || incompleteNpmDryRun.stdout).trim().slice(0, 500),
    },
    workDir,
  };

  const outDir = path.join(root, "docs/riverwood-upgrade/phase-16a");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "BACKUP_MIGRATION_REHEARSAL.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  const happyOk =
    countMatch &&
    indexVerification.ok &&
    dry.status === 0 &&
    apply.status === 0 &&
    afterApply?.legacyActiveBlocks === 3 &&
    afterApply?.v2ActiveNights === 3 &&
    !extraBeforeApply.stop;
  const stopsOk =
    stopCases.missing.stopped &&
    stopCases.ambiguous.stopped &&
    stopCases.orphan.stopped &&
    stopCases.conflict.stopped;
  const safetyOk =
    report.safetyChecks.migrationRefusedRiverwoodVilla &&
    report.safetyChecks.indexSetupRefusedRiverwoodVilla &&
    report.safetyChecks.npmDryRunIncompleteWithoutArgs;

  if (!happyOk || !stopsOk || !safetyOk) process.exitCode = 1;
  } finally {
    try {
      await client?.close();
    } catch {
      // Isolated client may already be closed.
    }
    try {
      await replSet?.stop();
    } catch {
      // Isolated replica set may already be stopped.
    }
    fs.rmSync(workDir, { recursive: true, force: true });
    logStep("isolated replica set stopped");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
