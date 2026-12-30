import { ObjectId, type ClientSession, type Db } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import type { RoomUnitDocument, UnitOperationalStatus } from "@/lib/domain/inventory/types";
import { normalizeRoomNumber, roomUnitCreateSchema, roomUnitUpdateSchema } from "@/lib/validation/inventory";

function toObjectId(id: string, label = "id"): ObjectId {
  if (!ObjectId.isValid(id)) {
    throw new DomainError("VALIDATION_ERROR", `Invalid ${label}.`);
  }
  return new ObjectId(id);
}

async function assertNoFutureAllocations(
  db: Db,
  unitId: ObjectId,
  session?: ClientSession
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const conflict = await db.collection(COLLECTION_NAMES.inventoryNights).findOne(
    {
      unitId,
      active: true,
      dateKey: { $gte: today },
    },
    { session }
  );

  if (conflict) {
    throw new DomainError(
      "CONFIGURATION_CONFLICT",
      "Cannot change unit while active or future inventory allocations exist.",
      { details: { unitId: unitId.toString(), dateKey: conflict.dateKey } }
    );
  }
}

export async function listRoomUnits(
  db: Db,
  filter?: { roomTypeId?: string; operationalStatus?: UnitOperationalStatus },
  session?: ClientSession
): Promise<RoomUnitDocument[]> {
  const query: Record<string, unknown> = {};
  if (filter?.roomTypeId) query.roomTypeId = toObjectId(filter.roomTypeId, "roomTypeId");
  if (filter?.operationalStatus) query.operationalStatus = filter.operationalStatus;

  return db
    .collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits)
    .find(query, { session })
    .sort({ normalizedRoomNumber: 1 })
    .toArray();
}

export async function getRoomUnit(
  db: Db,
  unitId: string,
  session?: ClientSession
): Promise<RoomUnitDocument | null> {
  return db.collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits).findOne(
    { _id: toObjectId(unitId, "unitId") },
    { session }
  );
}

export async function countOperationalUnits(
  db: Db,
  roomTypeId: string,
  session?: ClientSession
): Promise<number> {
  return db.collection(COLLECTION_NAMES.roomUnits).countDocuments(
    {
      roomTypeId: toObjectId(roomTypeId, "roomTypeId"),
      operationalStatus: "in_service",
    },
    { session }
  );
}

export async function createRoomUnit(
  db: Db,
  input: unknown,
  actorUid?: string,
  session?: ClientSession
): Promise<RoomUnitDocument> {
  const data = roomUnitCreateSchema.parse(input);
  const roomTypeId = toObjectId(data.roomTypeId, "roomTypeId");

  const room = await db.collection(roomsCollectionName()).findOne({ _id: roomTypeId }, { session });
  if (!room) {
    throw new DomainError("NOT_FOUND", "Room type not found.");
  }

  const normalizedRoomNumber = normalizeRoomNumber(data.roomNumber);
  const existing = await db.collection(COLLECTION_NAMES.roomUnits).findOne(
    { normalizedRoomNumber },
    { session }
  );
  if (existing) {
    throw new DomainError("VALIDATION_ERROR", `Room number ${data.roomNumber} already exists.`);
  }

  const now = new Date();
  const doc: RoomUnitDocument = {
    _id: new ObjectId(),
    roomTypeId,
    roomNumber: data.roomNumber.trim(),
    normalizedRoomNumber,
    internalName: data.internalName,
    floor: data.floor,
    building: data.building,
    operationalStatus: data.operationalStatus,
    notes: data.notes,
    createdAt: now,
    updatedAt: now,
    createdBy: actorUid,
    updatedBy: actorUid,
    version: 1,
  };

  try {
    await db.collection(COLLECTION_NAMES.roomUnits).insertOne(doc, { session });
  } catch (error: unknown) {
    const code = (error as { code?: number })?.code;
    if (code === 11000) {
      throw new DomainError("VALIDATION_ERROR", `Room number ${data.roomNumber} already exists.`);
    }
    throw error;
  }

  return doc;
}

export async function updateRoomUnit(
  db: Db,
  unitId: string,
  input: unknown,
  actorUid?: string,
  session?: ClientSession
): Promise<RoomUnitDocument> {
  const data = roomUnitUpdateSchema.parse(input);
  const _id = toObjectId(unitId, "unitId");
  const current = await getRoomUnit(db, unitId, session);
  if (!current) throw new DomainError("NOT_FOUND", "Physical unit not found.");

  if (typeof data.version === "number" && data.version !== current.version) {
    throw new DomainError("STALE_VERSION", "Unit was modified by another process.");
  }

  const nextRoomTypeId = data.roomTypeId ? toObjectId(data.roomTypeId, "roomTypeId") : current.roomTypeId;
  const reassigning = !nextRoomTypeId.equals(current.roomTypeId);
  const changingNumber =
    typeof data.roomNumber === "string" &&
    normalizeRoomNumber(data.roomNumber) !== current.normalizedRoomNumber;
  const disabling =
    data.operationalStatus &&
    data.operationalStatus !== "in_service" &&
    current.operationalStatus === "in_service";

  if (reassigning || changingNumber || disabling || data.operationalStatus === "archived") {
    await assertNoFutureAllocations(db, _id, session);
  }

  if (reassigning) {
    const room = await db.collection(roomsCollectionName()).findOne({ _id: nextRoomTypeId }, { session });
    if (!room) throw new DomainError("NOT_FOUND", "Target room type not found.");
  }

  const normalizedRoomNumber = data.roomNumber
    ? normalizeRoomNumber(data.roomNumber)
    : current.normalizedRoomNumber;

  if (changingNumber) {
    const clash = await db.collection(COLLECTION_NAMES.roomUnits).findOne(
      { normalizedRoomNumber, _id: { $ne: _id } },
      { session }
    );
    if (clash) {
      throw new DomainError("VALIDATION_ERROR", `Room number ${data.roomNumber} already exists.`);
    }
  }

  const update: Partial<RoomUnitDocument> = {
    updatedAt: new Date(),
    updatedBy: actorUid,
    version: current.version + 1,
  };

  if (data.roomNumber !== undefined) {
    update.roomNumber = data.roomNumber.trim();
    update.normalizedRoomNumber = normalizedRoomNumber;
  }
  if (data.internalName !== undefined) update.internalName = data.internalName;
  if (data.floor !== undefined) update.floor = data.floor;
  if (data.building !== undefined) update.building = data.building;
  if (data.notes !== undefined) update.notes = data.notes;
  if (data.operationalStatus !== undefined) {
    update.operationalStatus = data.operationalStatus;
    if (data.operationalStatus === "archived") update.archivedAt = new Date();
  }
  if (reassigning) update.roomTypeId = nextRoomTypeId;

  const result = await db.collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits).findOneAndUpdate(
    { _id, version: current.version },
    { $set: update },
    { returnDocument: "after", session }
  );

  if (!result) {
    throw new DomainError("STALE_VERSION", "Unit was modified by another process.");
  }

  return result;
}

export async function archiveRoomUnit(
  db: Db,
  unitId: string,
  actorUid?: string,
  session?: ClientSession
): Promise<RoomUnitDocument> {
  return updateRoomUnit(db, unitId, { operationalStatus: "archived" }, actorUid, session);
}

export async function restoreRoomUnit(
  db: Db,
  unitId: string,
  actorUid?: string,
  session?: ClientSession
): Promise<RoomUnitDocument> {
  return updateRoomUnit(db, unitId, { operationalStatus: "in_service" }, actorUid, session);
}
