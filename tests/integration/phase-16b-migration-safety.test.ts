import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient, ObjectId } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { updateInventoryMapping } from "@/lib/services/inventory-mapping";
import { createRoomUnit } from "@/lib/services/room-units";
import { DomainError } from "@/lib/domain/errors";

const root = path.resolve(__dirname, "../..");

type Seed = {
  dbName: string;
  roomA: ObjectId;
  roomB: ObjectId;
  unitA: ObjectId;
  unitB: ObjectId;
  bookingA: ObjectId;
  bookingB: ObjectId;
};

describe("Phase 16B migration safety", () => {
  let replSet: MongoMemoryReplSet;
  let client: MongoClient;
  let uri: string;
  const mappingFiles: string[] = [];

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
    uri = replSet.getUri();
    client = new MongoClient(uri);
    await client.connect();
  });

  afterAll(async () => {
    for (const file of mappingFiles) fs.rmSync(file, { force: true });
    await client.close(true);
    await replSet.stop();
  });

  async function seedHappy(label: string): Promise<Seed> {
    const dbName = `riverwood_test_inventory_p16b_${label}_${Date.now().toString().slice(-8)}`;
    const db = client.db(dbName);
    const roomA = new ObjectId();
    const roomB = new ObjectId();
    const unitA = new ObjectId();
    const unitB = new ObjectId();
    const bookingA = new ObjectId();
    const bookingB = new ObjectId();
    await db.collection("rooms").insertMany([
      { _id: roomA, name: "Room A", slug: `${label}-a` },
      { _id: roomB, name: "Room B", slug: `${label}-b` },
    ]);
    await db.collection("roomUnits").insertMany([
      { _id: unitA, roomTypeId: roomA, roomNumber: "A1", normalizedRoomNumber: `${label}-a1`, operationalStatus: "in_service" },
      { _id: unitB, roomTypeId: roomB, roomNumber: "B1", normalizedRoomNumber: `${label}-b1`, operationalStatus: "in_service" },
    ]);
    await db.collection("bookings").insertMany([
      { _id: bookingA, roomId: roomA.toString(), status: "confirmed" },
      { _id: bookingB, roomId: roomB.toString(), status: "pending" },
    ]);
    await db.collection("roomBlocks").insertMany([
      { roomId: roomA.toString(), bookingId: bookingA.toString(), bookingObjectId: bookingA, dateKey: "2027-09-01", active: true, status: "confirmed" },
      { roomId: roomA.toString(), bookingId: bookingA.toString(), bookingObjectId: bookingA, dateKey: "2027-09-02", active: true, status: "confirmed" },
      { roomId: roomB.toString(), bookingId: bookingB.toString(), bookingObjectId: bookingB, dateKey: "2027-09-03", active: true, status: "pending" },
    ]);
    await db.collection("inventoryNights").createIndex(
      { unitId: 1, dateKey: 1 },
      { unique: true, name: "uniq_active_unitId_dateKey", partialFilterExpression: { active: true } }
    );
    return { dbName, roomA, roomB, unitA, unitB, bookingA, bookingB };
  }

  function writeMapping(seed: Seed, mapping: Record<string, unknown>) {
    const file = path.join(os.tmpdir(), `phase16b-mapping-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.json`);
    fs.writeFileSync(file, JSON.stringify({ roomTypeToUnitId: mapping }, null, 2));
    mappingFiles.push(file);
    return file;
  }

  function runMigration(dbName: string, mappingFile: string, extra: string[] = []) {
    return spawnSync(
      "node",
      ["scripts/inventory-migration-dry-run.mjs", "--uri", uri, "--db", dbName, "--mapping", mappingFile, ...extra],
      { encoding: "utf8", cwd: root }
    );
  }

  function runAsync(command: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
    return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve, reject) => {
      const child = spawn(command, args, { cwd: root, env });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("error", reject);
      child.on("exit", (status) => resolve({ status, stdout, stderr }));
    });
  }

  async function counts(dbName: string) {
    const db = client.db(dbName);
    return {
      blocks: await db.collection("roomBlocks").countDocuments({ active: { $ne: false } }),
      nights: await db.collection("inventoryNights").countDocuments({ active: true }),
      blockDocs: await db.collection("roomBlocks").find({}).toArray(),
      nightDocs: await db.collection("inventoryNights").find({}).toArray(),
    };
  }

  it("migrates a complete mapping and keeps booking-to-unit-night relationships", async () => {
    const seed = await seedHappy("happy");
    const mapping = writeMapping(seed, {
      [seed.roomA.toString()]: seed.unitA.toString(),
      [seed.roomB.toString()]: seed.unitB.toString(),
    });
    const dry = runMigration(seed.dbName, mapping, ["--dry-run"]);
    expect(dry.status).toBe(0);
    const apply = runMigration(seed.dbName, mapping, ["--apply"]);
    expect(apply.status).toBe(0);
    const after = await counts(seed.dbName);
    expect(after.blocks).toBe(3);
    expect(after.nights).toBe(3);
    const nights = after.nightDocs;
    expect(nights.every((night) => night.source === "migration")).toBe(true);
    expect(nights.filter((night) => String(night.reservationId) === seed.bookingA.toString())).toHaveLength(2);
    expect(nights.filter((night) => String(night.reservationId) === seed.bookingB.toString())).toHaveLength(1);
  });

  it("fails closed for missing and ambiguous mappings without writing nights", async () => {
    const missingSeed = await seedHappy("missing");
    const missing = runMigration(
      missingSeed.dbName,
      writeMapping(missingSeed, { [missingSeed.roomA.toString()]: missingSeed.unitA.toString() }),
      ["--apply"]
    );
    expect(missing.status).toBe(2);
    expect(JSON.parse(missing.stdout).missingRoomType.length).toBeGreaterThan(0);
    expect((await counts(missingSeed.dbName)).nights).toBe(0);

    const ambiguousSeed = await seedHappy("ambiguous");
    const ambiguous = runMigration(
      ambiguousSeed.dbName,
      writeMapping(ambiguousSeed, {
        [ambiguousSeed.roomA.toString()]: [ambiguousSeed.unitA.toString(), ambiguousSeed.unitB.toString()],
        [ambiguousSeed.roomB.toString()]: ambiguousSeed.unitB.toString(),
      }),
      ["--apply"]
    );
    expect(ambiguous.status).toBe(2);
    expect(JSON.parse(ambiguous.stdout).ambiguous.length).toBeGreaterThan(0);
    expect((await counts(ambiguousSeed.dbName)).nights).toBe(0);
  });

  it("fails closed for orphan blocks and missing bookings without writing nights", async () => {
    const orphanSeed = await seedHappy("orphan");
    await client.db(orphanSeed.dbName).collection("roomBlocks").insertOne({
      roomId: new ObjectId().toString(),
      bookingId: orphanSeed.bookingA.toString(),
      bookingObjectId: orphanSeed.bookingA,
      dateKey: "2027-09-10",
      active: true,
      status: "confirmed",
    });
    const orphan = runMigration(
      orphanSeed.dbName,
      writeMapping(orphanSeed, {
        [orphanSeed.roomA.toString()]: orphanSeed.unitA.toString(),
        [orphanSeed.roomB.toString()]: orphanSeed.unitB.toString(),
      }),
      ["--apply"]
    );
    expect(orphan.status).toBe(2);
    expect(JSON.parse(orphan.stdout).orphans.length).toBeGreaterThan(0);
    expect((await counts(orphanSeed.dbName)).nights).toBe(0);

    const missingBookingSeed = await seedHappy("missing-booking");
    const ghost = new ObjectId();
    await client.db(missingBookingSeed.dbName).collection("roomBlocks").insertOne({
      roomId: missingBookingSeed.roomA.toString(),
      bookingId: ghost.toString(),
      bookingObjectId: ghost,
      dateKey: "2027-09-11",
      active: true,
      status: "confirmed",
    });
    const missingBooking = runMigration(
      missingBookingSeed.dbName,
      writeMapping(missingBookingSeed, {
        [missingBookingSeed.roomA.toString()]: missingBookingSeed.unitA.toString(),
        [missingBookingSeed.roomB.toString()]: missingBookingSeed.unitB.toString(),
      }),
      ["--apply"]
    );
    expect(missingBooking.status).toBe(2);
    expect(JSON.parse(missingBooking.stdout).missingBookings.length).toBeGreaterThan(0);
    expect((await counts(missingBookingSeed.dbName)).nights).toBe(0);
  });

  it("does not collapse conflicting allocations and leaves source data unchanged", async () => {
    const seed = await seedHappy("conflict");
    const other = new ObjectId();
    await client.db(seed.dbName).collection("bookings").insertOne({ _id: other, roomId: seed.roomA.toString(), status: "confirmed" });
    await client.db(seed.dbName).collection("roomBlocks").insertOne({
      roomId: seed.roomA.toString(),
      bookingId: other.toString(),
      bookingObjectId: other,
      dateKey: "2027-09-01",
      active: true,
      status: "confirmed",
    });
    const before = await counts(seed.dbName);
    const result = runMigration(
      seed.dbName,
      writeMapping(seed, {
        [seed.roomA.toString()]: seed.unitA.toString(),
        [seed.roomB.toString()]: seed.unitB.toString(),
      }),
      ["--apply"]
    );
    expect(result.status).toBe(2);
    const report = JSON.parse(result.stdout);
    expect(report.duplicateUnitNights.length).toBeGreaterThan(0);
    const after = await counts(seed.dbName);
    expect(after.blocks).toBe(before.blocks);
    expect(after.nights).toBe(0);
    expect(after.nights).not.toBe(3);
  });

  it("fails a count mismatch and an interrupted apply without partial writes", async () => {
    const mismatchSeed = await seedHappy("mismatch");
    await client.db(mismatchSeed.dbName).collection("inventoryNights").insertOne({
      unitId: new ObjectId(),
      dateKey: "2027-09-20",
      reservationId: new ObjectId(),
      active: true,
    });
    const mismatch = runMigration(
      mismatchSeed.dbName,
      writeMapping(mismatchSeed, {
        [mismatchSeed.roomA.toString()]: mismatchSeed.unitA.toString(),
        [mismatchSeed.roomB.toString()]: mismatchSeed.unitB.toString(),
      }),
      ["--apply"]
    );
    expect(mismatch.status).toBe(2);
    expect(JSON.parse(mismatch.stdout).countMismatches.length).toBeGreaterThan(0);
    expect((await counts(mismatchSeed.dbName)).nights).toBe(1);

    const interruptSeed = await seedHappy("interrupt");
    const interrupted = runMigration(
      interruptSeed.dbName,
      writeMapping(interruptSeed, {
        [interruptSeed.roomA.toString()]: interruptSeed.unitA.toString(),
        [interruptSeed.roomB.toString()]: interruptSeed.unitB.toString(),
      }),
      ["--apply", "--interrupt-after", "1"]
    );
    expect(interrupted.status).toBe(3);
    expect((await counts(interruptSeed.dbName)).nights).toBe(0);
    expect((await counts(interruptSeed.dbName)).blocks).toBe(3);
  });

  it("retries idempotently and still fails if a later conflict appears", async () => {
    const seed = await seedHappy("retry");
    const mapping = writeMapping(seed, {
      [seed.roomA.toString()]: seed.unitA.toString(),
      [seed.roomB.toString()]: seed.unitB.toString(),
    });
    expect(runMigration(seed.dbName, mapping, ["--apply"]).status).toBe(0);
    const retry = runMigration(seed.dbName, mapping, ["--apply"]);
    expect(retry.status).toBe(0);
    expect(JSON.parse(retry.stdout).inserted).toBe(0);
    expect((await counts(seed.dbName)).nights).toBe(3);

    const other = new ObjectId();
    await client.db(seed.dbName).collection("bookings").insertOne({ _id: other, roomId: seed.roomA.toString(), status: "confirmed" });
    await client.db(seed.dbName).collection("roomBlocks").insertOne({
      roomId: seed.roomA.toString(),
      bookingId: other.toString(),
      bookingObjectId: other,
      dateKey: "2027-09-01",
      active: true,
      status: "confirmed",
    });
    const conflictRetry = runMigration(seed.dbName, mapping, ["--apply"]);
    expect(conflictRetry.status).toBe(2);
    expect((await counts(seed.dbName)).nights).toBe(3);
  });

  it("sets physicalMappingApproved only after complete valid approval and rejects stale or conflicting maps", async () => {
    const dbName = `riverwood_test_inventory_phase16b_approval_${Date.now()}`;
    const db = client.db(dbName);
    await initializeBookingSettings(db);
    const roomA = new ObjectId();
    const roomB = new ObjectId();
    await db.collection(roomsCollectionName()).insertMany([
      { _id: roomA, name: "Approval A", slug: "approval-a" },
      { _id: roomB, name: "Approval B", slug: "approval-b" },
    ]);
    const unitA = await createRoomUnit(db, { roomTypeId: roomA.toString(), roomNumber: "AP-A1", operationalStatus: "in_service" });
    const unitB = await createRoomUnit(db, { roomTypeId: roomB.toString(), roomNumber: "AP-B1", operationalStatus: "in_service" });

    await expect(
      updateInventoryMapping(
        db,
        { roomTypeId: roomA.toString(), proposedUnitIds: [], approvalStatus: "approved", mappingVersion: 0 },
        "owner-1"
      )
    ).rejects.toBeInstanceOf(DomainError);

    await updateInventoryMapping(
      db,
      { roomTypeId: roomA.toString(), proposedUnitIds: [unitA._id.toString()], approvalStatus: "approved", mappingVersion: 0 },
      "owner-1"
    );
    let settings = await db.collection(COLLECTION_NAMES.bookingSettings).findOne({ _id: "default" } as never);
    expect(settings?.physicalMappingApproved).toBe(false);

    await expect(
      updateInventoryMapping(
        db,
        { roomTypeId: roomB.toString(), proposedUnitIds: [unitB._id.toString()], approvalStatus: "approved", mappingVersion: 9 },
        "owner-1"
      )
    ).rejects.toMatchObject({ code: "STALE_VERSION" });

    await expect(
      updateInventoryMapping(
        db,
        { roomTypeId: roomB.toString(), proposedUnitIds: [unitA._id.toString()], approvalStatus: "approved", mappingVersion: 0 },
        "owner-1"
      )
    ).rejects.toBeInstanceOf(DomainError);

    const approved = await updateInventoryMapping(
      db,
      { roomTypeId: roomB.toString(), proposedUnitIds: [unitB._id.toString()], approvalStatus: "approved", mappingVersion: 0 },
      "owner-1"
    );
    expect(approved.approvalStatus).toBe("approved");
    expect(approved.approvedBy).toBe("owner-1");
    expect(approved.approvedAt).toBeTruthy();
    settings = await db.collection(COLLECTION_NAMES.bookingSettings).findOne({ _id: "default" } as never);
    expect(settings?.physicalMappingApproved).toBe(true);
    expect(settings?.physicalMappingApprovedBy).toBe("owner-1");
    expect(settings?.physicalMappingApprovedAt).toBeTruthy();
  });

  it("completes isolated index setup without hanging", async () => {
    const dbName = `riverwood_test_inventory_p16b_idx_${Date.now().toString().slice(-8)}`;
    await client.db(dbName).collection("roomUnits").insertOne({
      roomNumber: "IX-1",
      normalizedRoomNumber: "ix-1",
      operationalStatus: "in_service",
    });
    const started = Date.now();
    const result = await runAsync("node", ["scripts/inventory-indexes-setup.mjs"], {
      ...process.env,
      MONGODB_URI: uri,
      MONGODB_DB: dbName,
    });
    expect(result.status).toBe(0);
    expect(Date.now() - started).toBeLessThan(15000);
    expect(JSON.parse(result.stdout.slice(result.stdout.indexOf("{"))).ok).toBe(true);
  });

  it("migrates valid multi-unit listings cleanly and fails closed on capacity overflow", async () => {
    const dbName = `riverwood_test_inventory_p16b_multi_${Date.now().toString().slice(-8)}`;
    const db = client.db(dbName);
    const roomMulti = new ObjectId();
    const unit1 = new ObjectId();
    const unit2 = new ObjectId();
    const b1 = new ObjectId();
    const b2 = new ObjectId();

    await db.collection("rooms").insertOne({ _id: roomMulti, name: "Multi Suite", slug: "multi-suite" });
    await db.collection("roomUnits").insertMany([
      { _id: unit1, roomTypeId: roomMulti, roomNumber: "M1", normalizedRoomNumber: "m1", operationalStatus: "in_service" },
      { _id: unit2, roomTypeId: roomMulti, roomNumber: "M2", normalizedRoomNumber: "m2", operationalStatus: "in_service" },
    ]);
    await db.collection("bookings").insertMany([
      { _id: b1, roomId: roomMulti.toString(), status: "confirmed" },
      { _id: b2, roomId: roomMulti.toString(), status: "confirmed" },
    ]);
    await db.collection("roomBlocks").insertMany([
      { roomId: roomMulti.toString(), bookingId: b1.toString(), bookingObjectId: b1, dateKey: "2027-11-01", active: true, status: "confirmed" },
      { roomId: roomMulti.toString(), bookingId: b1.toString(), bookingObjectId: b1, dateKey: "2027-11-02", active: true, status: "confirmed" },
      { roomId: roomMulti.toString(), bookingId: b2.toString(), bookingObjectId: b2, dateKey: "2027-11-01", active: true, status: "confirmed" },
    ]);
    await db.collection("inventoryNights").createIndex(
      { unitId: 1, dateKey: 1 },
      { unique: true, name: "uniq_active_unitId_dateKey", partialFilterExpression: { active: true } }
    );

    const mappingFile = path.join(os.tmpdir(), `phase16b-multi-${Date.now()}.json`);
    fs.writeFileSync(mappingFile, JSON.stringify({ roomTypeToUnitId: { [roomMulti.toString()]: [unit1.toString(), unit2.toString()] } }));
    mappingFiles.push(mappingFile);

    const applied = runMigration(dbName, mappingFile, ["--apply"]);
    expect(applied.status).toBe(0);
    const parsed = JSON.parse(applied.stdout);
    expect(parsed.matched).toBe(3);
    expect(parsed.activeInventoryNights).toBe(3);

    const b1Nights = await db.collection("inventoryNights").find({ reservationId: b1, active: true }).toArray();
    expect(b1Nights).toHaveLength(2);
    expect(new Set(b1Nights.map((n) => String(n.unitId))).size).toBe(1);

    // Capacity overflow (3rd booking on same date for 2 units) must fail closed
    const b3 = new ObjectId();
    await db.collection("bookings").insertOne({ _id: b3, roomId: roomMulti.toString(), status: "confirmed" });
    await db.collection("roomBlocks").insertOne({
      roomId: roomMulti.toString(),
      bookingId: b3.toString(),
      bookingObjectId: b3,
      dateKey: "2027-11-01",
      active: true,
      status: "confirmed",
    });

    const overflow = runMigration(dbName, mappingFile);
    expect(overflow.status).toBe(2);
    expect(JSON.parse(overflow.stdout).duplicateUnitNights.length).toBeGreaterThan(0);
  });
});
