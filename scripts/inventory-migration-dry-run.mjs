#!/usr/bin/env node
/**
 * Inventory migration dry-run / isolated apply tooling.
 *
 * Default: dry-run only (no writes).
 * Fail closed: missing, ambiguous, orphan, missing booking, duplicate
 * unit-night or conflicting allocation returns exit 2 and writes nothing.
 *
 * Usage:
 *   node scripts/inventory-migration-dry-run.mjs --uri <mongodb-uri> --db riverwood_test_inventory_demo --mapping ./mapping.json
 *   node scripts/inventory-migration-dry-run.mjs --uri <uri> --db riverwood_test_inventory_demo --mapping ./mapping.json --apply
 */

import fs from "node:fs";
import { MongoClient, ObjectId } from "mongodb";

function parseArgs(argv) {
  const args = {
    dryRun: true,
    allowAppDb: false,
    uri: process.env.MONGODB_TEST_URI || process.env.MONGODB_URI || "",
    db: "",
    mapping: "",
    interruptAfter: null,
  };

  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--apply") args.dryRun = false;
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "--allow-app-db") args.allowAppDb = true;
    else if (a === "--uri") args.uri = argv[++i];
    else if (a === "--db") args.db = argv[++i];
    else if (a === "--mapping") args.mapping = argv[++i];
    else if (a === "--interrupt-after") args.interruptAfter = Number(argv[++i]);
  }

  return args;
}

function assertSafeDbName(name, allowAppDb) {
  if (!name) throw new Error("--db is required");
  if (!name.startsWith("riverwood_test_inventory_") && !allowAppDb) {
    throw new Error(
      `Refusing database "${name}". Use prefix riverwood_test_inventory_ or pass --allow-app-db for dry-run against a named staging DB.`
    );
  }
  if (["riverwood-villa", "production", "prod"].includes(name) && !allowAppDb) {
    throw new Error(`Refusing application/production database name: ${name}`);
  }
}

function loadMapping(path) {
  if (!path) throw new Error("--mapping JSON file is required");
  const raw = JSON.parse(fs.readFileSync(path, "utf8"));
  if (!raw || typeof raw !== "object" || !raw.roomTypeToUnitId) {
    throw new Error("Mapping must be { roomTypeToUnitId: { [roomTypeId]: unitId | unitId[] }, bookingToUnitId?: { [bookingId]: unitId } }");
  }
  return raw;
}

function bookingIdOf(block) {
  if (block.bookingObjectId) return String(block.bookingObjectId);
  if (block.bookingId) return String(block.bookingId);
  return "";
}

function reservationObjectId(block) {
  const raw = bookingIdOf(block);
  if (!raw || !ObjectId.isValid(raw)) return null;
  return new ObjectId(raw);
}

function nightKey(unitId, dateKey) {
  return `${unitId}:${dateKey}`;
}

function explicitBookingUnitOverride(mapping, bookingId) {
  if (!bookingId || !mapping.bookingToUnitId || typeof mapping.bookingToUnitId !== "object") {
    return { present: false, unitId: "" };
  }
  if (!Object.prototype.hasOwnProperty.call(mapping.bookingToUnitId, bookingId)) {
    return { present: false, unitId: "" };
  }
  const mapped = mapping.bookingToUnitId[bookingId];
  return { present: true, unitId: typeof mapped === "string" ? mapped.trim() : "" };
}

function criticalCount(report) {
  return (
    report.missingRoomType.length +
    report.missingUnit.length +
    report.ambiguous.length +
    report.orphans.length +
    report.missingBookings.length +
    report.duplicateUnitNights.length +
    report.conflicts.length +
    report.countMismatches.length
  );
}

async function reconcile(db, mapping, session) {
  const options = session ? { session } : {};
  const report = {
    matched: 0,
    missingRoomType: [],
    missingUnit: [],
    ambiguous: [],
    orphans: [],
    missingBookings: [],
    duplicateUnitNights: [],
    conflicts: [],
    countMismatches: [],
    wouldInsert: 0,
    unchanged: 0,
    proposed: [],
  };

  const [blocks, rooms, bookings, units, nights] = await Promise.all([
    db.collection("roomBlocks").find({ active: { $ne: false } }, options).toArray(),
    db.collection("rooms").find({}, options).project({ _id: 1 }).toArray(),
    db.collection("bookings").find({}, options).project({ _id: 1 }).toArray(),
    db.collection("roomUnits").find({}, options).toArray(),
    db.collection("inventoryNights").find({ active: true }, options).toArray(),
  ]);

  const roomIds = new Set(rooms.map((row) => String(row._id)));
  const bookingIds = new Set(bookings.map((row) => String(row._id)));
  const unitById = new Map(units.map((unit) => [String(unit._id), unit]));
  const proposedByNight = new Map();
  const existingByNight = new Map();

  for (const night of nights) {
    const key = nightKey(String(night.unitId), night.dateKey);
    const rows = existingByNight.get(key) || [];
    rows.push(night);
    existingByNight.set(key, rows);
  }

  for (const [key, rows] of existingByNight) {
    if (rows.length > 1) {
      report.duplicateUnitNights.push({
        key,
        reason: "existing_duplicate_active_unit_night",
        reservationIds: rows.map((row) => String(row.reservationId || "")),
      });
    }
  }

  // Track unit-to-roomType claims across roomTypeToUnitId to catch cross-listing duplicates.
  const unitClaims = new Map();
  for (const [rtId, mapped] of Object.entries(mapping.roomTypeToUnitId)) {
    const ids = Array.isArray(mapped) ? mapped : typeof mapped === "string" && mapped ? [mapped] : [];
    for (const uId of ids) {
      if (typeof uId !== "string") continue;
      const set = unitClaims.get(uId) || new Set();
      set.add(rtId);
      unitClaims.set(uId, set);
    }
  }

  // Group valid blocks by (roomTypeId, bookingId) so multi-night bookings stay on one unit.
  const bookingGroups = new Map();
  const singleBlocksToProcess = [];

  for (const block of blocks) {
    const roomTypeId = String(block.roomId || "");
    const bookingId = bookingIdOf(block);
    const dateKey = block.dateKey;

    if (!roomTypeId || !roomIds.has(roomTypeId)) {
      report.orphans.push({
        roomTypeId,
        bookingId,
        dateKey,
        reason: roomTypeId ? "missing_room_type" : "missing_room_id",
      });
    }

    if (!bookingId || !bookingIds.has(bookingId) || !reservationObjectId(block)) {
      report.missingBookings.push({
        roomTypeId,
        bookingId,
        dateKey,
        reason: bookingId ? "missing_booking" : "missing_booking_reference",
      });
    }

    // Explicit bookingToUnitId wins over a renamed/replaced legacy roomTypeId.
    // Missing units, orphans, missing bookings, duplicates and conflicts still fail closed.
    const override = explicitBookingUnitOverride(mapping, bookingId);
    if (override.present) {
      const overrideUnitId = override.unitId;
      if (!overrideUnitId || !unitById.has(overrideUnitId)) {
        report.missingUnit.push({ roomTypeId, unitId: overrideUnitId, dateKey, bookingId });
        continue;
      }
      const overrideUnit = unitById.get(overrideUnitId);
      const overrideRoomTypeId = String(overrideUnit.roomTypeId || "");
      if (!overrideRoomTypeId || !roomIds.has(overrideRoomTypeId)) {
        report.conflicts.push({
          unitId: overrideUnitId,
          dateKey,
          bookingId,
          reason: "override_unit_room_type_missing",
        });
        continue;
      }
      singleBlocksToProcess.push({
        block,
        unitId: overrideUnitId,
        roomTypeId: overrideRoomTypeId,
        bookingId,
      });
      continue;
    }

    const mapped = mapping.roomTypeToUnitId[roomTypeId];
    if (mapped == null || mapped === "") {
      report.missingRoomType.push({ roomTypeId, dateKey, bookingId });
      continue;
    }

    if (Array.isArray(mapped)) {
      if (mapped.length === 0 || mapped.some((id) => typeof id !== "string" || !id)) {
        report.ambiguous.push({ roomTypeId, unitIds: mapped, dateKey, bookingId });
        continue;
      }
      const missingIds = mapped.filter((id) => !unitById.has(id));
      if (missingIds.length > 0) {
        report.missingUnit.push({ roomTypeId, unitId: missingIds[0], dateKey, bookingId });
        continue;
      }
      const invalidOwnershipOrClaim = mapped.some((id) => {
        const unit = unitById.get(id);
        const claims = unitClaims.get(id);
        return String(unit.roomTypeId) !== roomTypeId || (claims && claims.size > 1);
      });
      if (invalidOwnershipOrClaim) {
        report.ambiguous.push({ roomTypeId, unitIds: mapped, dateKey, bookingId });
        continue;
      }

      const groupKey = `${roomTypeId}::${bookingId}`;
      const group = bookingGroups.get(groupKey) || { roomTypeId, bookingId, unitPool: mapped, blocks: [] };
      group.blocks.push(block);
      bookingGroups.set(groupKey, group);
      continue;
    }

    if (typeof mapped !== "string") {
      report.ambiguous.push({ roomTypeId, unitIds: mapped, dateKey, bookingId });
      continue;
    }
    if (!unitById.has(String(mapped))) {
      report.missingUnit.push({ roomTypeId, unitId: mapped, dateKey, bookingId });
      continue;
    }

    const unit = unitById.get(String(mapped));
    if (String(unit.roomTypeId) !== roomTypeId) {
      report.conflicts.push({
        unitId: mapped,
        dateKey,
        bookingId,
        reason: "mapped_unit_belongs_to_another_room_type",
      });
      continue;
    }

    singleBlocksToProcess.push({ block, unitId: String(mapped), roomTypeId, bookingId });
  }

  for (const { block, unitId, roomTypeId, bookingId } of singleBlocksToProcess) {
    const proposal = {
      unitId,
      roomTypeId,
      dateKey: block.dateKey,
      bookingId,
      reservationId: reservationObjectId(block),
      status: block.status,
      allocationType: block.status === "pending" ? "pending_hold" : "reservation",
    };
    const key = nightKey(proposal.unitId, proposal.dateKey);
    const proposedRows = proposedByNight.get(key) || [];
    proposedRows.push(proposal);
    proposedByNight.set(key, proposedRows);
    report.proposed.push(proposal);
  }

  // Assign multi-unit booking groups deterministically to an available unit in their pool.
  const sortedGroups = [...bookingGroups.values()].sort((a, b) => a.bookingId.localeCompare(b.bookingId));
  for (const group of sortedGroups) {
    const explicitUnitId = mapping.bookingToUnitId?.[group.bookingId];
    let chosenUnitId = null;

    if (explicitUnitId) {
      if (!group.unitPool.includes(explicitUnitId)) {
        report.conflicts.push({
          unitId: explicitUnitId,
          dateKey: group.blocks[0]?.dateKey,
          bookingId: group.bookingId,
          reason: "bookingToUnitId_not_in_room_type_pool",
        });
        continue;
      }
      chosenUnitId = explicitUnitId;
    } else {
      for (const candidateUnitId of group.unitPool) {
        const allNightsFree = group.blocks.every((block) => {
          const key = nightKey(candidateUnitId, block.dateKey);
          const proposedConflict = (proposedByNight.get(key) || []).length > 0;
          const existing = existingByNight.get(key) || [];
          const existingConflict = existing.some((row) => String(row.reservationId || "") !== group.bookingId);
          return !proposedConflict && !existingConflict;
        });
        if (allNightsFree) {
          chosenUnitId = candidateUnitId;
          break;
        }
      }
      if (!chosenUnitId) {
        chosenUnitId = group.unitPool[0];
      }
    }

    for (const block of group.blocks) {
      const proposal = {
        unitId: chosenUnitId,
        roomTypeId: group.roomTypeId,
        dateKey: block.dateKey,
        bookingId: group.bookingId,
        reservationId: reservationObjectId(block),
        status: block.status,
        allocationType: block.status === "pending" ? "pending_hold" : "reservation",
      };
      const key = nightKey(proposal.unitId, proposal.dateKey);
      const proposedRows = proposedByNight.get(key) || [];
      proposedRows.push(proposal);
      proposedByNight.set(key, proposedRows);
      report.proposed.push(proposal);
    }
  }

  for (const [key, rows] of proposedByNight) {
    const reservationIds = [...new Set(rows.map((row) => row.bookingId))];
    if (rows.length > 1) {
      report.duplicateUnitNights.push({
        key,
        reason: "multiple_legacy_blocks_map_to_same_unit_night",
        reservationIds,
      });
    }

    const existing = existingByNight.get(key) || [];
    if (existing.length === 1) {
      const owner = String(existing[0].reservationId || "");
      if (rows.some((row) => row.bookingId !== owner)) {
        report.conflicts.push({
          key,
          reason: "existing_inventory_night_owned_by_another_reservation",
          reservationId: owner,
          proposedReservationIds: reservationIds,
        });
      }
    }
  }

  const blocked =
    report.missingRoomType.length +
    report.missingUnit.length +
    report.ambiguous.length +
    report.orphans.length +
    report.missingBookings.length +
    report.duplicateUnitNights.length +
    report.conflicts.length;

  if (blocked === 0) {
    for (const proposal of report.proposed) {
      const existing = existingByNight.get(nightKey(proposal.unitId, proposal.dateKey)) || [];
      if (existing.length === 1 && String(existing[0].reservationId || "") === proposal.bookingId) {
        report.unchanged += 1;
        report.matched += 1;
      } else if (existing.length === 0) {
        report.wouldInsert += 1;
        report.matched += 1;
      }
    }

    for (const night of nights) {
      const key = nightKey(String(night.unitId), night.dateKey);
      if (!proposedByNight.has(key)) {
        report.countMismatches.push({
          key,
          reason: "existing_night_has_no_matching_legacy_block",
          reservationId: String(night.reservationId || ""),
        });
      }
    }
  }

  report.activeLegacyBlocks = blocks.length;
  report.activeInventoryNights = nights.length;
  return report;
}

async function verifyApplied(db, mapping, session) {
  const report = await reconcile(db, mapping, session);
  const nights = await db.collection("inventoryNights").find({ active: true }, session ? { session } : {}).toArray();
  const byKey = new Map(nights.map((night) => [nightKey(String(night.unitId), night.dateKey), night]));

  if (report.activeLegacyBlocks !== nights.length) {
    report.countMismatches.push({
      reason: "active_block_count_does_not_equal_active_night_count",
      activeLegacyBlocks: report.activeLegacyBlocks,
      activeInventoryNights: nights.length,
    });
  }

  for (const proposal of report.proposed) {
    const night = byKey.get(nightKey(proposal.unitId, proposal.dateKey));
    if (!night) {
      report.countMismatches.push({
        reason: "missing_migrated_night",
        unitId: proposal.unitId,
        dateKey: proposal.dateKey,
        bookingId: proposal.bookingId,
      });
      continue;
    }
    if (String(night.reservationId || "") !== proposal.bookingId) {
      report.conflicts.push({
        reason: "migrated_night_booking_mismatch",
        unitId: proposal.unitId,
        dateKey: proposal.dateKey,
        expectedBookingId: proposal.bookingId,
        actualReservationId: String(night.reservationId || ""),
      });
    }
  }

  return report;
}

async function applyMigration(client, db, mapping, interruptAfter) {
  const session = client.startSession();
  let inserted = 0;
  try {
    await session.withTransaction(async () => {
      const preflight = await reconcile(db, mapping, session);
      if (criticalCount(preflight) > 0) {
        const error = new Error("PREFLIGHT_FAILED");
        error.report = preflight;
        throw error;
      }

      for (const proposal of preflight.proposed) {
        const existing = await db.collection("inventoryNights").findOne(
          {
            unitId: new ObjectId(proposal.unitId),
            dateKey: proposal.dateKey,
            active: true,
          },
          { session }
        );

        if (existing) {
          if (String(existing.reservationId || "") !== proposal.bookingId) {
            const error = new Error("CONFLICT_DURING_APPLY");
            error.report = {
              ...preflight,
              conflicts: [
                ...preflight.conflicts,
                {
                  unitId: proposal.unitId,
                  dateKey: proposal.dateKey,
                  reason: "existing_inventory_night_owned_by_another_reservation",
                },
              ],
            };
            throw error;
          }
          continue;
        }

        await db.collection("inventoryNights").insertOne(
          {
            unitId: new ObjectId(proposal.unitId),
            roomTypeId: new ObjectId(proposal.roomTypeId),
            dateKey: proposal.dateKey,
            allocationType: proposal.allocationType,
            reservationId: proposal.reservationId,
            status: proposal.status,
            active: true,
            source: "migration",
            createdAt: new Date(),
            updatedAt: new Date(),
            schemaVersion: 1,
          },
          { session }
        );
        inserted += 1;
        if (interruptAfter != null && inserted >= interruptAfter) {
          throw new Error("INTERRUPTED_APPLY");
        }
      }

      const verified = await verifyApplied(db, mapping, session);
      if (criticalCount(verified) > 0) {
        const error = new Error("POST_APPLY_MISMATCH");
        error.report = verified;
        throw error;
      }
    });
  } finally {
    await session.endSession();
  }
  return inserted;
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.uri) throw new Error("MongoDB URI required via --uri or MONGODB_TEST_URI");
  assertSafeDbName(args.db, args.allowAppDb);
  if (args.interruptAfter != null && !args.db.startsWith("riverwood_test_inventory_")) {
    throw new Error("--interrupt-after is allowed only on riverwood_test_inventory_* databases");
  }
  const mapping = loadMapping(args.mapping);

  const client = new MongoClient(args.uri);
  await client.connect();
  const db = client.db(args.db);

  const connectedName = db.databaseName;
  if (connectedName !== args.db) {
    throw new Error(`Connected DB mismatch: expected ${args.db}, got ${connectedName}`);
  }

  const before = {
    roomBlocks: await db.collection("roomBlocks").countDocuments(),
    inventoryNights: await db.collection("inventoryNights").countDocuments(),
  };

  const report = {
    dryRun: args.dryRun,
    database: connectedName,
    ...(await reconcile(db, mapping)),
    inserted: 0,
    before,
    after: before,
  };
  delete report.proposed;

  if (criticalCount(report) > 0) {
    report.after = {
      roomBlocks: await db.collection("roomBlocks").countDocuments(),
      inventoryNights: await db.collection("inventoryNights").countDocuments(),
    };
    console.log(JSON.stringify(report, null, 2));
    await client.close(true);
    process.exit(2);
  }

  if (!args.dryRun) {
    try {
      report.inserted = await applyMigration(client, db, mapping, args.interruptAfter);
      const verified = await verifyApplied(db, mapping);
      Object.assign(report, {
        matched: verified.matched,
        missingRoomType: verified.missingRoomType,
        missingUnit: verified.missingUnit,
        ambiguous: verified.ambiguous,
        orphans: verified.orphans,
        missingBookings: verified.missingBookings,
        duplicateUnitNights: verified.duplicateUnitNights,
        conflicts: verified.conflicts,
        countMismatches: verified.countMismatches,
        wouldInsert: verified.wouldInsert,
        unchanged: verified.unchanged,
        activeLegacyBlocks: verified.activeLegacyBlocks,
        activeInventoryNights: verified.activeInventoryNights,
      });
    } catch (error) {
      const failed = error.report || report;
      const output = {
        dryRun: false,
        database: connectedName,
        ...failed,
        inserted: 0,
        interrupted: error.message === "INTERRUPTED_APPLY",
        error: error instanceof Error ? error.message : String(error),
        before,
        after: {
          roomBlocks: await db.collection("roomBlocks").countDocuments(),
          inventoryNights: await db.collection("inventoryNights").countDocuments(),
        },
      };
      delete output.proposed;
      console.log(JSON.stringify(output, null, 2));
      await client.close(true);
      process.exit(error.message === "INTERRUPTED_APPLY" ? 3 : 2);
    }
  }

  report.after = {
    roomBlocks: await db.collection("roomBlocks").countDocuments(),
    inventoryNights: await db.collection("inventoryNights").countDocuments(),
  };

  console.log(JSON.stringify(report, null, 2));
  await client.close(true);
  process.exit(criticalCount(report) > 0 ? 2 : 0);
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
