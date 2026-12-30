import { createHash } from "node:crypto";
import type { ClientSession, Db } from "mongodb";
import { z } from "zod";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import type { RoomUnitDocument } from "@/lib/domain/inventory/types";
import { detectRoomNumberConflicts, generateRoomNumbers } from "@/lib/inventory/room-number-batch";
import { createRoomUnit, listRoomUnits } from "@/lib/services/room-units";
import { normalizeRoomNumber, roomUnitCreateSchema } from "@/lib/validation/inventory";

export const bulkRoomUnitCreateSchema = z.object({
  roomTypeId: z.string().min(1),
  operationalStatus: z.enum(["in_service", "out_of_service", "archived"]).default("in_service"),
  floor: z.string().max(64).optional(),
  building: z.string().max(64).optional(),
  notes: z.string().max(2000).optional(),
  idempotencyKey: z.string().max(128).optional(),
  batch: z.object({
    quantity: z.number().int().min(1).max(50),
    prefix: z.string().max(32).optional(),
    startNumber: z.number().int().min(0).optional(),
    padding: z.number().int().min(0).max(6).optional(),
    roomNumbers: z.array(z.string().min(1).max(64)).optional(),
  }),
});

export type BulkRoomUnitPreview = {
  roomNumbers: string[];
  conflicts: ReturnType<typeof detectRoomNumberConflicts>;
};

export async function previewBulkRoomUnits(
  db: Db,
  input: unknown,
  session?: ClientSession
): Promise<BulkRoomUnitPreview> {
  const data = bulkRoomUnitCreateSchema.parse(input);
  const numbers = generateRoomNumbers({
    quantity: data.batch.quantity,
    prefix: data.batch.prefix,
    startNumber: data.batch.startNumber,
    padding: data.batch.padding,
    manualNumbers: data.batch.roomNumbers,
  });

  const existing = await listRoomUnits(db, undefined, session);
  const existingNorm = new Set(existing.map((u) => u.normalizedRoomNumber));
  const conflicts = detectRoomNumberConflicts(numbers, existingNorm);

  return { roomNumbers: numbers, conflicts };
}

async function claimBulkIdempotency(
  db: Db,
  key: string,
  requestHash: string,
  session?: ClientSession
): Promise<RoomUnitDocument[] | null> {
  const collection = db.collection(COLLECTION_NAMES.idempotencyKeys);
  const existing = await collection.findOne({ key }, { session });
  if (existing?.responsePayload) {
    return existing.responsePayload as RoomUnitDocument[];
  }
  if (existing && existing.requestHash !== requestHash) {
    throw new DomainError("CONFIGURATION_CONFLICT", "Idempotency key reused with a different payload.");
  }
  if (!existing) {
    await collection.insertOne(
      {
        key,
        requestHash,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
      { session }
    );
  }
  return null;
}

export async function createRoomUnitsBulk(
  db: Db,
  input: unknown,
  actorUid?: string,
  session?: ClientSession
): Promise<RoomUnitDocument[]> {
  const data = bulkRoomUnitCreateSchema.parse(input);
  const requestHash = createHash("sha256").update(JSON.stringify(data)).digest("hex");
  if (data.idempotencyKey) {
    const cached = await claimBulkIdempotency(db, data.idempotencyKey, requestHash, session);
    if (cached) return cached;
  }
  const preview = await previewBulkRoomUnits(db, data, session);

  if (preview.conflicts.internalDuplicates.length > 0 || preview.conflicts.externalDuplicates.length > 0) {
    throw new DomainError("VALIDATION_ERROR", "Room number conflicts detected in batch.", {
      details: preview.conflicts,
      httpStatus: 409,
    });
  }

  const run = async (s: ClientSession) => {
    const created: RoomUnitDocument[] = [];
    for (const roomNumber of preview.roomNumbers) {
      const parsed = roomUnitCreateSchema.parse({
        roomTypeId: data.roomTypeId,
        roomNumber,
        operationalStatus: data.operationalStatus,
        floor: data.floor,
        building: data.building,
        notes: data.notes,
      });
      const norm = normalizeRoomNumber(roomNumber);
      const clash = await db.collection(COLLECTION_NAMES.roomUnits).findOne(
        { normalizedRoomNumber: norm },
        { session: s }
      );
      if (clash) {
        throw new DomainError("VALIDATION_ERROR", `Room number ${roomNumber} already exists.`, { httpStatus: 409 });
      }
      const unit = await createRoomUnit(db, parsed, actorUid, s);
      created.push(unit);
    }
    return created;
  };

  const finalize = async (created: RoomUnitDocument[], s?: ClientSession) => {
    if (data.idempotencyKey) {
      await db.collection(COLLECTION_NAMES.idempotencyKeys).updateOne(
        { key: data.idempotencyKey },
        { $set: { responsePayload: created, completedAt: new Date() } },
        { session: s }
      );
    }
    return created;
  };

  if (session) {
    return finalize(await run(session), session);
  }

  const client = db.client;
  const activeSession = client.startSession();
  try {
    let result: RoomUnitDocument[] = [];
    await activeSession.withTransaction(async () => {
      result = await run(activeSession);
      result = await finalize(result, activeSession);
    });
    return result;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw error;
  } finally {
    await activeSession.endSession();
  }
}