import { randomBytes, timingSafeEqual } from "node:crypto";
import { MongoServerError, ObjectId, type Db, type MongoClient } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import type { IcalSyncStatus, InventoryNightDocument, RoomUnitDocument } from "@/lib/domain/inventory/types";
import { buildExportSpansFromNights, generateIcalFeed } from "@/lib/ical/generator";
import { addDaysToDateKey, parseIcalEvents, yesterdayUtcDateKey } from "@/lib/ical/parser";
import { fetchIcalFeedSafely, validateIcalImportUrl } from "@/lib/ical/ssrf";

export const ICAL_BOOKING_COM_SOURCE = "ical_booking_com";

export type RoomTypeIcalFields = {
  _id: ObjectId;
  name?: string;
  slug?: string;
  status?: string;
  isAvailable?: boolean;
  icalImportUrl?: string;
  icalExportToken?: string;
  icalSyncEnabled?: boolean;
  icalLastSyncedAt?: Date;
  icalLastSyncStatus?: IcalSyncStatus;
  icalLastSyncError?: string;
};

export type IcalSyncConflict = {
  targetType: "unit" | "room";
  targetId: string;
  unitId: string;
  dateKey: string;
  existingAllocationType: string;
  existingSource?: string;
};

export type IcalSyncTargetError = {
  targetType: "unit" | "room";
  targetId: string;
  label: string;
  error: string;
};

export type IcalSyncSummary = {
  dryRun: boolean;
  syncedCount: number;
  nightsAdded: number;
  nightsReleased: number;
  conflicts: IcalSyncConflict[];
  errors: IcalSyncTargetError[];
};

export function generateIcalExportToken(): string {
  return randomBytes(32).toString("hex");
}

export function verifyIcalExportToken(expected: string | undefined, provided: string | null): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected.trim(), "utf8");
  const b = Buffer.from(provided.trim(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

async function syncSingleUnit(
  db: Db,
  unit: RoomUnitDocument,
  importUrl: string,
  targetType: "unit" | "room",
  targetId: string,
  options: {
    dryRun: boolean;
    minDateKey: string;
    fetchImpl?: typeof fetch;
    now: Date;
  }
): Promise<{
  added: number;
  released: number;
  conflicts: IcalSyncConflict[];
}> {
  const rawFeed = await fetchIcalFeedSafely(importUrl, { fetchImpl: options.fetchImpl });
  const parsed = parseIcalEvents(rawFeed, { minDateKey: options.minDateKey });
  const parsedDateSet = new Set(parsed.dateKeys);

  const existingActive = await db
    .collection<InventoryNightDocument>(COLLECTION_NAMES.inventoryNights)
    .find({
      unitId: unit._id,
      active: true,
      dateKey: { $gte: options.minDateKey },
    })
    .toArray();

  const existingOtaByDate = new Map<string, InventoryNightDocument>();
  const existingProtectedByDate = new Map<string, InventoryNightDocument>();

  for (const night of existingActive) {
    if (night.source === ICAL_BOOKING_COM_SOURCE) {
      existingOtaByDate.set(night.dateKey, night);
    } else {
      existingProtectedByDate.set(night.dateKey, night);
    }
  }

  const conflicts: IcalSyncConflict[] = [];
  const toInsert: InventoryNightDocument[] = [];

  for (const parsedNight of parsed.nights) {
    const protectedNight = existingProtectedByDate.get(parsedNight.dateKey);
    if (protectedNight) {
      conflicts.push({
        targetType,
        targetId,
        unitId: unit._id.toString(),
        dateKey: parsedNight.dateKey,
        existingAllocationType: protectedNight.allocationType,
        existingSource: protectedNight.source,
      });
      continue;
    }

    if (!existingOtaByDate.has(parsedNight.dateKey)) {
      toInsert.push({
        _id: new ObjectId(),
        unitId: unit._id,
        roomTypeId: unit.roomTypeId,
        dateKey: parsedNight.dateKey,
        allocationType: "ota_block",
        status: "ota_block",
        active: true,
        source: ICAL_BOOKING_COM_SOURCE,
        externalUid: parsedNight.externalUid,
        createdAt: options.now,
        updatedAt: options.now,
        schemaVersion: 1,
      });
    }
  }

  const toReleaseIds: ObjectId[] = [];
  for (const [dateKey, night] of existingOtaByDate.entries()) {
    if (!parsedDateSet.has(dateKey)) {
      toReleaseIds.push(night._id);
    }
  }

  let added = toInsert.length;
  const released = toReleaseIds.length;

  if (!options.dryRun) {
    if (toInsert.length > 0) {
      added = 0;
      const collection = db.collection<InventoryNightDocument>(COLLECTION_NAMES.inventoryNights);
      for (const doc of toInsert) {
        try {
          await collection.insertOne(doc);
          added += 1;
        } catch (err) {
          if (err instanceof MongoServerError && err.code === 11000) {
            // Concurrent booking or block claimed this unit+dateKey first; never overwrite.
            const winner = await collection.findOne({ unitId: doc.unitId, dateKey: doc.dateKey, active: true });
            conflicts.push({
              targetType,
              targetId,
              unitId: unit._id.toString(),
              dateKey: doc.dateKey,
              existingAllocationType: winner?.allocationType || "unknown",
              existingSource: winner?.source,
            });
          } else {
            throw err;
          }
        }
      }
    }

    if (toReleaseIds.length > 0) {
      await db.collection<InventoryNightDocument>(COLLECTION_NAMES.inventoryNights).updateMany(
        { _id: { $in: toReleaseIds }, active: true, source: ICAL_BOOKING_COM_SOURCE },
        {
          $set: {
            active: false,
            releasedAt: options.now,
            releaseReason: "ical_sync_cancelled",
            updatedAt: options.now,
          },
        }
      );
    }
  }

  return { added, released, conflicts };
}

export async function syncIcalCalendars(
  _client: MongoClient,
  db: Db,
  options?: {
    dryRun?: boolean;
    targetType?: "unit" | "room";
    targetId?: string;
    fetchImpl?: typeof fetch;
    now?: Date;
  }
): Promise<IcalSyncSummary> {
  const dryRun = Boolean(options?.dryRun);
  const now = options?.now ?? new Date();
  const minDateKey = yesterdayUtcDateKey(now);

  const unitFilter: Record<string, unknown> = {
    operationalStatus: { $ne: "archived" },
    icalSyncEnabled: true,
    icalImportUrl: { $exists: true, $nin: ["", null] },
  };
  if (options?.targetType === "unit" && options.targetId) {
    if (!ObjectId.isValid(options.targetId)) {
      return { dryRun, syncedCount: 0, nightsAdded: 0, nightsReleased: 0, conflicts: [], errors: [{ targetType: "unit", targetId: options.targetId, label: options.targetId, error: "Invalid unit ID." }] };
    }
    unitFilter._id = new ObjectId(options.targetId);
  }

  const unitTargets =
    options?.targetType === "room"
      ? []
      : await db.collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits).find(unitFilter).toArray();

  const roomFilter: Record<string, unknown> = {
    status: { $ne: "inactive" },
    isAvailable: { $ne: false },
    icalSyncEnabled: true,
    icalImportUrl: { $exists: true, $nin: ["", null] },
  };
  if (options?.targetType === "room" && options.targetId) {
    if (!ObjectId.isValid(options.targetId)) {
      return { dryRun, syncedCount: 0, nightsAdded: 0, nightsReleased: 0, conflicts: [], errors: [{ targetType: "room", targetId: options.targetId, label: options.targetId, error: "Invalid room ID." }] };
    }
    roomFilter._id = new ObjectId(options.targetId);
  }

  const roomTargets =
    options?.targetType === "unit"
      ? []
      : await db.collection<RoomTypeIcalFields>(roomsCollectionName()).find(roomFilter).toArray();

  let syncedCount = 0;
  let nightsAdded = 0;
  let nightsReleased = 0;
  const conflicts: IcalSyncConflict[] = [];
  const errors: IcalSyncTargetError[] = [];

  const unitIdsWithOwnFeed = new Set(unitTargets.map((u) => u._id.toString()));

  for (const unit of unitTargets) {
    const targetId = unit._id.toString();
    const label = unit.roomNumber || targetId;
    try {
      const url = unit.icalImportUrl || "";
      validateIcalImportUrl(url);
      const res = await syncSingleUnit(db, unit, url, "unit", targetId, {
        dryRun,
        minDateKey,
        fetchImpl: options?.fetchImpl,
        now,
      });
      syncedCount += 1;
      nightsAdded += res.added;
      nightsReleased += res.released;
      conflicts.push(...res.conflicts);

      if (!dryRun) {
        await db.collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits).updateOne(
          { _id: unit._id },
          {
            $set: {
              icalLastSyncedAt: now,
              icalLastSyncStatus: "ok",
              icalLastSyncError: "",
              updatedAt: now,
            },
          }
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "iCal sync failed.";
      errors.push({ targetType: "unit", targetId, label, error: message });
      if (!dryRun) {
        await db.collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits).updateOne(
          { _id: unit._id },
          {
            $set: {
              icalLastSyncedAt: now,
              icalLastSyncStatus: "error",
              icalLastSyncError: message,
              updatedAt: now,
            },
          }
        );
      }
    }
  }

  for (const room of roomTargets) {
    const targetId = room._id.toString();
    const label = room.name || room.slug || targetId;
    try {
      const url = room.icalImportUrl || "";
      validateIcalImportUrl(url);
      const childUnits = await db
        .collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits)
        .find({
          roomTypeId: room._id,
          operationalStatus: "in_service",
        })
        .toArray();

      const eligibleUnits = childUnits.filter((u) => !unitIdsWithOwnFeed.has(u._id.toString()));
      if (eligibleUnits.length === 0) {
        if (!dryRun) {
          await db.collection<RoomTypeIcalFields>(roomsCollectionName()).updateOne(
            { _id: room._id },
            {
              $set: {
                icalLastSyncedAt: now,
                icalLastSyncStatus: "skipped",
                icalLastSyncError: "No eligible in-service physical units without unit-level feeds.",
              },
            }
          );
        }
        continue;
      }

      for (const unit of eligibleUnits) {
        const res = await syncSingleUnit(db, unit, url, "room", targetId, {
          dryRun,
          minDateKey,
          fetchImpl: options?.fetchImpl,
          now,
        });
        nightsAdded += res.added;
        nightsReleased += res.released;
        conflicts.push(...res.conflicts);
      }
      syncedCount += 1;

      if (!dryRun) {
        await db.collection<RoomTypeIcalFields>(roomsCollectionName()).updateOne(
          { _id: room._id },
          {
            $set: {
              icalLastSyncedAt: now,
              icalLastSyncStatus: "ok",
              icalLastSyncError: "",
            },
          }
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "iCal sync failed.";
      errors.push({ targetType: "room", targetId, label, error: message });
      if (!dryRun) {
        await db.collection<RoomTypeIcalFields>(roomsCollectionName()).updateOne(
          { _id: room._id },
          {
            $set: {
              icalLastSyncedAt: now,
              icalLastSyncStatus: "error",
              icalLastSyncError: message,
            },
          }
        );
      }
    }
  }

  return {
    dryRun,
    syncedCount,
    nightsAdded,
    nightsReleased,
    conflicts,
    errors,
  };
}

export type ResolvedExportTarget =
  | {
      kind: "unit";
      id: string;
      slug: string;
      calendarName: string;
      exportToken?: string;
      unit: RoomUnitDocument;
    }
  | {
      kind: "room";
      id: string;
      slug: string;
      calendarName: string;
      exportToken?: string;
      room: RoomTypeIcalFields;
    };

export async function resolveIcalExportTarget(
  db: Db,
  roomIdOrSlug: string
): Promise<ResolvedExportTarget | null> {
  const trimmed = roomIdOrSlug.trim();
  if (!trimmed) return null;

  if (ObjectId.isValid(trimmed)) {
    const oid = new ObjectId(trimmed);
    const unit = await db
      .collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits)
      .findOne({ _id: oid, operationalStatus: { $ne: "archived" } });
    if (unit) {
      return {
        kind: "unit",
        id: unit._id.toString(),
        slug: unit.normalizedRoomNumber.toLowerCase(),
        calendarName: `Riverwood Villa - ${unit.roomNumber}`,
        exportToken: unit.icalExportToken,
        unit,
      };
    }

    const room = await db
      .collection<RoomTypeIcalFields>(roomsCollectionName())
      .findOne({ _id: oid, status: { $ne: "inactive" } });
    if (room) {
      return {
        kind: "room",
        id: room._id.toString(),
        slug: room.slug || room._id.toString(),
        calendarName: `Riverwood Villa - ${room.name || "Room"}`,
        exportToken: room.icalExportToken,
        room,
      };
    }
  }

  const normalizedUnit = trimmed.toUpperCase().replace(/\s+/g, "");
  const unitByNumber = await db
    .collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits)
    .findOne({ normalizedRoomNumber: normalizedUnit, operationalStatus: { $ne: "archived" } });
  if (unitByNumber) {
    return {
      kind: "unit",
      id: unitByNumber._id.toString(),
      slug: unitByNumber.normalizedRoomNumber.toLowerCase(),
      calendarName: `Riverwood Villa - ${unitByNumber.roomNumber}`,
      exportToken: unitByNumber.icalExportToken,
      unit: unitByNumber,
    };
  }

  const roomBySlug = await db
    .collection<RoomTypeIcalFields>(roomsCollectionName())
    .findOne({ slug: trimmed, status: { $ne: "inactive" } });
  if (roomBySlug) {
    return {
      kind: "room",
      id: roomBySlug._id.toString(),
      slug: roomBySlug.slug || roomBySlug._id.toString(),
      calendarName: `Riverwood Villa - ${roomBySlug.name || "Room"}`,
      exportToken: roomBySlug.icalExportToken,
      room: roomBySlug,
    };
  }

  return null;
}

export async function buildIcalExportBody(
  db: Db,
  target: ResolvedExportTarget,
  now: Date = new Date()
): Promise<string> {
  const todayKey = now.toISOString().slice(0, 10);
  const startKey = addDaysToDateKey(todayKey, -7);
  const endKey = addDaysToDateKey(todayKey, 548); // ~18 months

  if (target.kind === "unit") {
    const nights = await db
      .collection<InventoryNightDocument>(COLLECTION_NAMES.inventoryNights)
      .find({
        unitId: target.unit._id,
        active: true,
        dateKey: { $gte: startKey, $lte: endKey },
      })
      .toArray();

    const spans = buildExportSpansFromNights(nights, {
      excludeSources: [ICAL_BOOKING_COM_SOURCE],
    });

    return generateIcalFeed({
      targetId: target.id,
      calendarName: target.calendarName,
      spans,
      now,
    });
  }

  // Room-type export: a date is blocked on the room type when ALL in-service units are blocked.
  const units = await db
    .collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits)
    .find({ roomTypeId: target.room._id, operationalStatus: "in_service" })
    .toArray();

  if (units.length === 0) {
    return generateIcalFeed({
      targetId: target.id,
      calendarName: target.calendarName,
      spans: [],
      now,
    });
  }

  const unitIds = units.map((u) => u._id);
  const nights = await db
    .collection<InventoryNightDocument>(COLLECTION_NAMES.inventoryNights)
    .find({
      unitId: { $in: unitIds },
      active: true,
      dateKey: { $gte: startKey, $lte: endKey },
    })
    .toArray();

  const blockedUnitsByDate = new Map<string, Set<string>>();
  for (const night of nights) {
    if (night.source === ICAL_BOOKING_COM_SOURCE) continue;
    let set = blockedUnitsByDate.get(night.dateKey);
    if (!set) {
      set = new Set<string>();
      blockedUnitsByDate.set(night.dateKey, set);
    }
    set.add(night.unitId.toString());
  }

  const fullyBookedDates: string[] = [];
  for (const [dateKey, unitSet] of blockedUnitsByDate.entries()) {
    if (unitSet.size >= units.length) {
      fullyBookedDates.push(dateKey);
    }
  }

  const spans = buildExportSpansFromNights(
    fullyBookedDates.map((dateKey) => ({ dateKey })),
    { excludeSources: [] }
  );

  return generateIcalFeed({
    targetId: target.id,
    calendarName: target.calendarName,
    spans,
    now,
  });
}
