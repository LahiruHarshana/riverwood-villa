#!/usr/bin/env node
/**
 * Phase 16B isolated migration safety rehearsal.
 * Uses only an in-memory replica set. Never reads production.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { MongoClient, ObjectId } from "mongodb";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const stamp = Date.now();

function run(args, env = {}) {
  return spawnSync("node", args, {
    encoding: "utf8",
    cwd: root,
    timeout: 20000,
    env: { ...process.env, ...env },
  });
}

function runAsync(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("node", args, {
      cwd: root,
      env: { ...process.env, ...env },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`Command timed out: node ${args.join(" ")}`));
    }, 20000);
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr, error: null });
    });
  });
}

function parse(stdout) {
  try {
    return JSON.parse(stdout);
  } catch {
    return { parseError: true, stdout };
  }
}

async function seed(db, ids) {
  await db.collection("rooms").insertMany([
    { _id: ids.roomA, name: "Room A", slug: "room-a" },
    { _id: ids.roomB, name: "Room B", slug: "room-b" },
  ]);
  await db.collection("bookings").insertMany([
    { _id: ids.bookingA, roomId: ids.roomA.toString(), status: "confirmed" },
    { _id: ids.bookingB, roomId: ids.roomB.toString(), status: "pending" },
  ]);
  await db.collection("roomUnits").insertMany([
    { _id: ids.unitA, roomTypeId: ids.roomA, roomNumber: "A1", normalizedRoomNumber: "a1", operationalStatus: "in_service" },
    { _id: ids.unitB, roomTypeId: ids.roomB, roomNumber: "B1", normalizedRoomNumber: "b1", operationalStatus: "in_service" },
  ]);
  await db.collection("roomBlocks").insertMany([
    { roomId: ids.roomA.toString(), bookingId: ids.bookingA.toString(), bookingObjectId: ids.bookingA, dateKey: "2027-10-01", active: true, status: "confirmed" },
    { roomId: ids.roomA.toString(), bookingId: ids.bookingA.toString(), bookingObjectId: ids.bookingA, dateKey: "2027-10-02", active: true, status: "confirmed" },
    { roomId: ids.roomB.toString(), bookingId: ids.bookingB.toString(), bookingObjectId: ids.bookingB, dateKey: "2027-10-03", active: true, status: "pending" },
  ]);
}

async function main() {
  const workDir = fs.mkdtempSync(path.join(root, ".tmp-phase16b-"));
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  const uri = replSet.getUri();
  const client = new MongoClient(uri);
  await client.connect();

  const ids = {
    roomA: new ObjectId(),
    roomB: new ObjectId(),
    unitA: new ObjectId(),
    unitB: new ObjectId(),
    bookingA: new ObjectId(),
    bookingB: new ObjectId(),
  };

  const happyDb = `riverwood_test_inventory_p16b_happy_${stamp}`;
  await seed(client.db(happyDb), ids);
  await client.close(true);
  const mappingPath = path.join(workDir, "complete.json");
  fs.writeFileSync(
    mappingPath,
    JSON.stringify({ roomTypeToUnitId: { [ids.roomA.toString()]: ids.unitA.toString(), [ids.roomB.toString()]: ids.unitB.toString() } }, null, 2)
  );

  const indexSetup = await runAsync(["scripts/inventory-indexes-setup.mjs"], { MONGODB_URI: uri, MONGODB_DB: happyDb });
  await client.connect();
  const dry = run(["scripts/inventory-migration-dry-run.mjs", "--uri", uri, "--db", happyDb, "--mapping", mappingPath, "--dry-run"]);
  const apply = run(["scripts/inventory-migration-dry-run.mjs", "--uri", uri, "--db", happyDb, "--mapping", mappingPath, "--apply"]);
  const retry = run(["scripts/inventory-migration-dry-run.mjs", "--uri", uri, "--db", happyDb, "--mapping", mappingPath, "--apply"]);
  const happyCounts = {
    blocks: await client.db(happyDb).collection("roomBlocks").countDocuments({ active: { $ne: false } }),
    nights: await client.db(happyDb).collection("inventoryNights").countDocuments({ active: true }),
  };

  async function stopCase(label, mutate, mapping) {
    const dbName = `riverwood_test_inventory_p16b_${label}_${stamp}`;
    await seed(client.db(dbName), ids);
    await mutate(client.db(dbName));
    const file = path.join(workDir, `${label}.json`);
    fs.writeFileSync(file, JSON.stringify({ roomTypeToUnitId: mapping }, null, 2));
    const beforeNights = await client.db(dbName).collection("inventoryNights").countDocuments();
    const beforeBlocks = await client.db(dbName).collection("roomBlocks").countDocuments();
    const result = run(["scripts/inventory-migration-dry-run.mjs", "--uri", uri, "--db", dbName, "--mapping", file, "--apply"]);
    return {
      exit: result.status,
      report: parse(result.stdout),
      beforeNights,
      afterNights: await client.db(dbName).collection("inventoryNights").countDocuments(),
      beforeBlocks,
      afterBlocks: await client.db(dbName).collection("roomBlocks").countDocuments(),
    };
  }

  const missing = await stopCase("missing", async () => undefined, { [ids.roomA.toString()]: ids.unitA.toString() });
  const ambiguous = await stopCase("ambiguous", async () => undefined, {
    [ids.roomA.toString()]: [ids.unitA.toString(), ids.unitB.toString()],
    [ids.roomB.toString()]: ids.unitB.toString(),
  });
  const orphan = await stopCase(
    "orphan",
    async (db) => {
      await db.collection("roomBlocks").insertOne({
        roomId: new ObjectId().toString(),
        bookingId: ids.bookingA.toString(),
        bookingObjectId: ids.bookingA,
        dateKey: "2027-10-10",
        active: true,
        status: "confirmed",
      });
    },
    { [ids.roomA.toString()]: ids.unitA.toString(), [ids.roomB.toString()]: ids.unitB.toString() }
  );
  const missingBooking = await stopCase(
    "missing_booking",
    async (db) => {
      const ghost = new ObjectId();
      await db.collection("roomBlocks").insertOne({
        roomId: ids.roomA.toString(),
        bookingId: ghost.toString(),
        bookingObjectId: ghost,
        dateKey: "2027-10-11",
        active: true,
        status: "confirmed",
      });
    },
    { [ids.roomA.toString()]: ids.unitA.toString(), [ids.roomB.toString()]: ids.unitB.toString() }
  );
  const conflict = await stopCase(
    "conflict",
    async (db) => {
      const other = new ObjectId();
      await db.collection("bookings").insertOne({ _id: other, roomId: ids.roomA.toString(), status: "confirmed" });
      await db.collection("roomBlocks").insertOne({
        roomId: ids.roomA.toString(),
        bookingId: other.toString(),
        bookingObjectId: other,
        dateKey: "2027-10-01",
        active: true,
        status: "confirmed",
      });
    },
    { [ids.roomA.toString()]: ids.unitA.toString(), [ids.roomB.toString()]: ids.unitB.toString() }
  );

  const interruptDb = `riverwood_test_inventory_p16b_interrupt_${stamp}`;
  await seed(client.db(interruptDb), ids);
  const interrupted = run([
    "scripts/inventory-migration-dry-run.mjs",
    "--uri",
    uri,
    "--db",
    interruptDb,
    "--mapping",
    mappingPath,
    "--apply",
    "--interrupt-after",
    "1",
  ]);
  const interruptedNights = await client.db(interruptDb).collection("inventoryNights").countDocuments();
  const interruptedBlocks = await client.db(interruptDb).collection("roomBlocks").countDocuments();

  await client.close(true);
  await replSet.stop();
  fs.rmSync(workDir, { recursive: true, force: true });

  const report = {
    productionConnected: false,
    indexSetup: { exit: indexSetup.status, timedOut: Boolean(indexSetup.error), stdout: indexSetup.stdout },
    happyPath: {
      dryRunExit: dry.status,
      applyExit: apply.status,
      retryExit: retry.status,
      retryInserted: parse(retry.stdout).inserted,
      counts: happyCounts,
    },
    stopCases: { missing, ambiguous, orphan, missingBooking, conflict },
    interrupted: {
      exit: interrupted.status,
      nights: interruptedNights,
      blocks: interruptedBlocks,
    },
  };

  const outDir = path.join(root, "docs/riverwood-upgrade/phase-16b");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "REHEARSAL.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  const stopsOk = [missing, ambiguous, orphan, missingBooking, conflict].every(
    (item) => item.exit === 2 && item.afterNights === item.beforeNights && item.afterBlocks === item.beforeBlocks
  );
  const ok =
    indexSetup.status === 0 &&
    dry.status === 0 &&
    apply.status === 0 &&
    retry.status === 0 &&
    happyCounts.blocks === 3 &&
    happyCounts.nights === 3 &&
    stopsOk &&
    interrupted.status === 3 &&
    interruptedNights === 0 &&
    interruptedBlocks === 3;
  if (!ok) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
