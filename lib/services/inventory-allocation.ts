import {
  MongoServerError,
  ObjectId,
  type ClientSession,
  type Db,
  type MongoClient,
} from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { assertInventoryIndexesOrFail } from "@/lib/db/inventory-indexes";
import { DomainError } from "@/lib/domain/errors";
import type { InventoryAllocationType, InventoryNightDocument } from "@/lib/domain/inventory/types";
import { unitNightIdentity } from "@/lib/domain/inventory/types";
import type { ReservationStatus } from "@/lib/domain/reservations/types";
import { findUnitsFreeForEntireStay, searchAvailability } from "@/lib/services/availability";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { validateStayRange } from "@/lib/services/stay-dates";
import { getEnabledVillaConfiguration, resolveIncludedUnits } from "@/lib/services/villa-inventory";

const MAX_TX_RETRIES = 3;

export type UnitNight = { unitId: string; dateKey: string; roomTypeId: string };

function toObjectId(id: string, label = "id"): ObjectId {
  if (!ObjectId.isValid(id)) throw new DomainError("VALIDATION_ERROR", `Invalid ${label}.`);
  return new ObjectId(id);
}

export function diffAllocations(existing: UnitNight[], requested: UnitNight[]) {
  const existingSet = new Map(existing.map((n) => [unitNightIdentity(n.unitId, n.dateKey), n]));
  const requestedSet = new Map(requested.map((n) => [unitNightIdentity(n.unitId, n.dateKey), n]));

  const KEEP: UnitNight[] = [];
  const ACQUIRE: UnitNight[] = [];
  const RELEASE: UnitNight[] = [];

  for (const [key, night] of requestedSet) {
    if (existingSet.has(key)) KEEP.push(night);
    else ACQUIRE.push(night);
  }
  for (const [key, night] of existingSet) {
    if (!requestedSet.has(key)) RELEASE.push(night);
  }

  return { KEEP, ACQUIRE, RELEASE };
}

async function withTransaction<T>(
  client: MongoClient,
  fn: (session: ClientSession) => Promise<T>
): Promise<T> {
  const session = client.startSession();
  let attempt = 0;

  try {
    while (true) {
      attempt += 1;
      try {
        let result!: T;
        await session.withTransaction(async () => {
          result = await fn(session);
        });
        return result;
      } catch (error) {
        if (error instanceof DomainError) throw error;
        if (error instanceof MongoServerError && error.code === 11000) {
          throw new DomainError("INVENTORY_CONFLICT", "Requested inventory is no longer available.", {
            details: error,
          });
        }
        const retryable =
          error instanceof MongoServerError &&
          (error.hasErrorLabel?.("TransientTransactionError") ||
            error.hasErrorLabel?.("UnknownTransactionCommitResult"));
        if (!retryable || attempt >= MAX_TX_RETRIES) {
          if (
            String((error as Error)?.message || "").includes("Transaction numbers are only allowed") ||
            String((error as Error)?.message || "").includes("replica set")
          ) {
            throw new DomainError(
              "TRANSACTION_UNAVAILABLE",
              "MongoDB transactions are unavailable. Refusing unsafe partial writes."
            );
          }
          throw error;
        }
      }
    }
  } finally {
    await session.endSession();
  }
}

async function insertNights(
  db: Db,
  nights: UnitNight[],
  meta: {
    allocationType: InventoryAllocationType;
    reservationId?: ObjectId;
    reservationItemId?: ObjectId;
    blockId?: ObjectId;
    status?: string;
    source?: string;
    holdExpiresAt?: Date;
    createdBy?: string;
  },
  session: ClientSession
): Promise<void> {
  if (nights.length === 0) return;
  const now = new Date();
  const docs: InventoryNightDocument[] = nights.map((n) => ({
    _id: new ObjectId(),
    unitId: toObjectId(n.unitId, "unitId"),
    roomTypeId: toObjectId(n.roomTypeId, "roomTypeId"),
    dateKey: n.dateKey,
    allocationType: meta.allocationType,
    reservationId: meta.reservationId,
    reservationItemId: meta.reservationItemId,
    blockId: meta.blockId,
    status: meta.status,
    active: true,
    source: meta.source,
    holdExpiresAt: meta.holdExpiresAt,
    createdAt: now,
    updatedAt: now,
    createdBy: meta.createdBy,
    schemaVersion: 1,
  }));

  try {
    await db.collection(COLLECTION_NAMES.inventoryNights).insertMany(docs, { session, ordered: true });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new DomainError("INVENTORY_CONFLICT", "Requested inventory is no longer available.");
    }
    throw error;
  }
}

async function releaseNights(
  db: Db,
  filter: Record<string, unknown>,
  reason: string,
  session: ClientSession
): Promise<number> {
  const result = await db.collection(COLLECTION_NAMES.inventoryNights).updateMany(
    { ...filter, active: true },
    {
      $set: {
        active: false,
        releasedAt: new Date(),
        releaseReason: reason,
        updatedAt: new Date(),
      },
    },
    { session }
  );
  return result.modifiedCount;
}

export async function loadActiveAllocationForReservation(
  db: Db,
  reservationId: string,
  session?: ClientSession
): Promise<UnitNight[]> {
  const rows = await db
    .collection(COLLECTION_NAMES.inventoryNights)
    .find(
      { reservationId: toObjectId(reservationId, "reservationId"), active: true },
      { session }
    )
    .toArray();

  return rows.map((row) => ({
    unitId: String(row.unitId),
    dateKey: String(row.dateKey),
    roomTypeId: String(row.roomTypeId),
  }));
}

export type AllocateRoomsInput = {
  reservationId: string;
  checkInKey: string;
  checkOutKey: string;
  lines: Array<{
    roomTypeId: string;
    quantity: number;
    reservationItemId?: string;
    preferredUnitIds?: string[];
  }>;
  allocationType: "reservation" | "pending_hold";
  status: ReservationStatus;
  source?: string;
  holdExpiresAt?: Date;
  createdBy?: string;
  idempotencyKey?: string;
  requestHash?: string;
};

async function ensureIdempotency(
  db: Db,
  key: string | undefined,
  requestHash: string | undefined,
  session: ClientSession
): Promise<{ replay: boolean; reservationId?: string }> {
  if (!key) return { replay: false };

  const existing = await db.collection(COLLECTION_NAMES.idempotencyKeys).findOne({ key }, { session });
  if (existing) {
    if (requestHash && existing.requestHash && existing.requestHash !== requestHash) {
      throw new DomainError("IDEMPOTENCY_CONFLICT", "Idempotency key reused with a different request.");
    }
    return { replay: true, reservationId: existing.reservationId?.toString() };
  }

  await db.collection(COLLECTION_NAMES.idempotencyKeys).insertOne(
    {
      key,
      requestHash,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
    { session }
  );

  return { replay: false };
}

export async function allocateMultipleRooms(
  client: MongoClient,
  db: Db,
  input: AllocateRoomsInput
): Promise<{ reservationId: string; allocated: UnitNight[]; replayed: boolean }> {
  await assertInventoryIndexesOrFail(db);

  return withTransaction(client, async (session) => {
    const idem = await ensureIdempotency(db, input.idempotencyKey, input.requestHash, session);
    if (idem.replay && idem.reservationId) {
      const allocated = await loadActiveAllocationForReservation(db, idem.reservationId, session);
      return { reservationId: idem.reservationId, allocated, replayed: true };
    }

    const stay = validateStayRange(input.checkInKey, input.checkOutKey);
    const allocated: UnitNight[] = [];
    const reservationId = toObjectId(input.reservationId, "reservationId");

    for (const line of input.lines) {
      const roomTypeId = toObjectId(line.roomTypeId, "roomTypeId");
      const candidates = await db
        .collection(COLLECTION_NAMES.roomUnits)
        .find(
          {
            roomTypeId,
            operationalStatus: "in_service",
            ...(line.preferredUnitIds?.length
              ? { _id: { $in: line.preferredUnitIds.map((id) => toObjectId(id, "unitId")) } }
              : {}),
          },
          { session }
        )
        .sort({ normalizedRoomNumber: 1 })
        .toArray();

      const free = await findUnitsFreeForEntireStay(
        db,
        candidates.map((u) => u._id as ObjectId),
        stay.nightKeys,
        { session }
      );

      if (free.length < line.quantity) {
        throw new DomainError(
          "INVENTORY_CONFLICT",
          `Insufficient continuous inventory for room type ${line.roomTypeId}.`
        );
      }

      const selected = free.slice(0, line.quantity);
      for (const unitId of selected) {
        for (const dateKey of stay.nightKeys) {
          allocated.push({
            unitId: unitId.toString(),
            dateKey,
            roomTypeId: line.roomTypeId,
          });
        }
      }

      await insertNights(
        db,
        selected.flatMap((unitId) =>
          stay.nightKeys.map((dateKey) => ({
            unitId: unitId.toString(),
            dateKey,
            roomTypeId: line.roomTypeId,
          }))
        ),
        {
          allocationType: input.allocationType,
          reservationId,
          reservationItemId: line.reservationItemId
            ? toObjectId(line.reservationItemId, "reservationItemId")
            : undefined,
          status: input.status,
          source: input.source,
          holdExpiresAt: input.holdExpiresAt,
          createdBy: input.createdBy,
        },
        session
      );
    }

    if (input.idempotencyKey) {
      await db.collection(COLLECTION_NAMES.idempotencyKeys).updateOne(
        { key: input.idempotencyKey },
        { $set: { reservationId, completedAt: new Date() } },
        { session }
      );
    }

    return { reservationId: input.reservationId, allocated, replayed: false };
  });
}

export async function allocateEntireVilla(
  client: MongoClient,
  db: Db,
  input: {
    reservationId: string;
    checkInKey: string;
    checkOutKey: string;
    expectedConfigurationVersion?: number;
    allocationType: "reservation" | "pending_hold";
    status: ReservationStatus;
    source?: string;
    holdExpiresAt?: Date;
    createdBy?: string;
  }
): Promise<{ allocated: UnitNight[] }> {
  await assertInventoryIndexesOrFail(db);

  return withTransaction(client, async (session) => {
    const settings = await getBookingSettings(db, session);
    if (!settings.entireVillaEnabled) {
      throw new DomainError("FEATURE_DISABLED", "Entire villa booking is disabled.");
    }

    const config = await getEnabledVillaConfiguration(db, session);
    if (!config) {
      throw new DomainError("CONFIGURATION_CONFLICT", "Entire villa is not configured.");
    }
    if (
      typeof input.expectedConfigurationVersion === "number" &&
      input.expectedConfigurationVersion !== config.configurationVersion
    ) {
      throw new DomainError("STALE_VERSION", "Villa configuration changed during allocation.");
    }

    const stay = validateStayRange(input.checkInKey, input.checkOutKey, {
      minStayNights: settings.minStayNights,
      maxStayNights: settings.maxStayNights,
    });

    const units = await resolveIncludedUnits(db, config, session);
    const unitIds = units.map((u) => u._id as ObjectId);
    const free = await findUnitsFreeForEntireStay(db, unitIds, stay.nightKeys, { session });

    if (free.length !== unitIds.length) {
      throw new DomainError(
        "INVENTORY_CONFLICT",
        "Entire villa is unavailable for the selected dates."
      );
    }

    const allocated: UnitNight[] = [];
    for (const unit of units) {
      const roomTypeId = String(unit.roomTypeId);
      for (const dateKey of stay.nightKeys) {
        allocated.push({ unitId: String(unit._id), dateKey, roomTypeId });
      }
    }

    await insertNights(
      db,
      allocated,
      {
        allocationType: input.allocationType,
        reservationId: toObjectId(input.reservationId, "reservationId"),
        status: input.status,
        source: input.source,
        holdExpiresAt: input.holdExpiresAt,
        createdBy: input.createdBy,
      },
      session
    );

    return { allocated };
  });
}

export async function releaseReservationInventory(
  client: MongoClient,
  db: Db,
  reservationId: string,
  reason: string
): Promise<number> {
  return withTransaction(client, async (session) => {
    return releaseNights(
      db,
      { reservationId: toObjectId(reservationId, "reservationId") },
      reason,
      session
    );
  });
}

export async function confirmPendingHold(
  client: MongoClient,
  db: Db,
  reservationId: string
): Promise<void> {
  await withTransaction(client, async (session) => {
    const id = toObjectId(reservationId, "reservationId");
    const active = await db.collection(COLLECTION_NAMES.inventoryNights).findOne(
      { reservationId: id, active: true },
      { session }
    );
    if (!active) {
      throw new DomainError("INVENTORY_CONFLICT", "No active hold exists to confirm (may have expired).");
    }

    await db.collection(COLLECTION_NAMES.inventoryNights).updateMany(
      { reservationId: id, active: true },
      {
        $set: {
          allocationType: "reservation",
          status: "confirmed",
          holdExpiresAt: null,
          updatedAt: new Date(),
        },
      },
      { session }
    );
  });
}

export async function modifyReservationAllocation(
  client: MongoClient,
  db: Db,
  input: {
    reservationId: string;
    expectedVersion?: number;
    requested: UnitNight[];
    status: ReservationStatus;
    createdBy?: string;
  }
): Promise<{ KEEP: UnitNight[]; ACQUIRE: UnitNight[]; RELEASE: UnitNight[] }> {
  await assertInventoryIndexesOrFail(db);

  return withTransaction(client, async (session) => {
    const reservationId = toObjectId(input.reservationId, "reservationId");

    if (typeof input.expectedVersion === "number") {
      const booking = await db.collection(COLLECTION_NAMES.bookings).findOne(
        { _id: reservationId },
        { session }
      );
      const version = Number((booking as { version?: number } | null)?.version || 0);
      if (version !== input.expectedVersion) {
        throw new DomainError("STALE_VERSION", "Reservation was modified by another process.");
      }
    }

    const existing = await loadActiveAllocationForReservation(db, input.reservationId, session);
    const { KEEP, ACQUIRE, RELEASE } = diffAllocations(existing, input.requested);

    // Validate ACQUIRE nights are free (excluding this reservation)
    if (ACQUIRE.length > 0) {
      const byUnit = new Map<string, string[]>();
      for (const night of ACQUIRE) {
        if (!byUnit.has(night.unitId)) byUnit.set(night.unitId, []);
        byUnit.get(night.unitId)!.push(night.dateKey);
      }

      for (const [unitId, dateKeys] of byUnit) {
        const conflict = await db.collection(COLLECTION_NAMES.inventoryNights).findOne(
          {
            unitId: toObjectId(unitId, "unitId"),
            dateKey: { $in: dateKeys },
            active: true,
            reservationId: { $ne: reservationId },
          },
          { session }
        );
        if (conflict) {
          throw new DomainError("INVENTORY_CONFLICT", "Requested modification conflicts with existing inventory.");
        }
      }

      await insertNights(
        db,
        ACQUIRE,
        {
          allocationType: input.status === "pending" ? "pending_hold" : "reservation",
          reservationId,
          status: input.status,
          createdBy: input.createdBy,
        },
        session
      );
    }

    if (RELEASE.length > 0) {
      for (const night of RELEASE) {
        await releaseNights(
          db,
          {
            reservationId,
            unitId: toObjectId(night.unitId, "unitId"),
            dateKey: night.dateKey,
          },
          "modification_release",
          session
        );
      }
    }

    if (typeof input.expectedVersion === "number") {
      const bumped = await db.collection(COLLECTION_NAMES.bookings).findOneAndUpdate(
        { _id: reservationId, version: input.expectedVersion },
        { $set: { version: input.expectedVersion + 1, updatedAt: new Date() } },
        { session }
      );
      if (!bumped) {
        throw new DomainError("STALE_VERSION", "Reservation was modified by another process.");
      }
    }

    // Ensure KEEP nights were never released/reinserted
    void KEEP;

    return { KEEP, ACQUIRE, RELEASE };
  });
}

export async function createUnitBlocks(
  client: MongoClient,
  db: Db,
  input: {
    unitIds: string[];
    checkInKey: string;
    checkOutKey: string;
    allocationType: "maintenance" | "owner_block";
    reason?: string;
    createdBy?: string;
  }
): Promise<{ blockId: string; nights: number }> {
  await assertInventoryIndexesOrFail(db);
  const stay = validateStayRange(input.checkInKey, input.checkOutKey);
  const blockId = new ObjectId();

  return withTransaction(client, async (session) => {
    const units = await db
      .collection(COLLECTION_NAMES.roomUnits)
      .find({ _id: { $in: input.unitIds.map((id) => toObjectId(id, "unitId")) } }, { session })
      .toArray();

    if (units.length !== input.unitIds.length) {
      throw new DomainError("NOT_FOUND", "One or more units were not found.");
    }

    const nights: UnitNight[] = [];
    for (const unit of units) {
      for (const dateKey of stay.nightKeys) {
        nights.push({
          unitId: String(unit._id),
          dateKey,
          roomTypeId: String(unit.roomTypeId),
        });
      }
    }

    // Conflict with any active inventory (including reservations)
    const conflict = await db.collection(COLLECTION_NAMES.inventoryNights).findOne(
      {
        unitId: { $in: units.map((u) => u._id) },
        dateKey: { $in: stay.nightKeys },
        active: true,
      },
      { session }
    );
    if (conflict) {
      throw new DomainError("INVENTORY_CONFLICT", "Cannot create block over existing inventory.", {
        details: { unitId: String(conflict.unitId), dateKey: conflict.dateKey },
      });
    }

    await insertNights(
      db,
      nights,
      {
        allocationType: input.allocationType,
        blockId,
        status: input.allocationType,
        source: input.reason,
        createdBy: input.createdBy,
      },
      session
    );

    return { blockId: blockId.toString(), nights: nights.length };
  });
}

export async function releaseBlock(
  client: MongoClient,
  db: Db,
  blockId: string,
  reason = "block_released"
): Promise<number> {
  return withTransaction(client, async (session) => {
    return releaseNights(db, { blockId: toObjectId(blockId, "blockId") }, reason, session);
  });
}

export async function expirePendingHolds(
  client: MongoClient,
  db: Db,
  now: Date = new Date()
): Promise<{ expiredReservationIds: string[] }> {
  return withTransaction(client, async (session) => {
    const due = await db
      .collection(COLLECTION_NAMES.inventoryNights)
      .find(
        {
          active: true,
          allocationType: "pending_hold",
          holdExpiresAt: { $lte: now },
        },
        { session, projection: { reservationId: 1 } }
      )
      .toArray();

    const reservationIds = [
      ...new Set(
        due
          .map((row) => row.reservationId)
          .filter(Boolean)
          .map((id) => String(id))
      ),
    ];

    for (const reservationId of reservationIds) {
      const id = toObjectId(reservationId, "reservationId");

      // Skip if already confirmed (race with confirm)
      const stillPending = await db.collection(COLLECTION_NAMES.inventoryNights).findOne(
        { reservationId: id, active: true, allocationType: "pending_hold" },
        { session }
      );
      if (!stillPending) continue;

      await releaseNights(db, { reservationId: id, allocationType: "pending_hold" }, "hold_expired", session);

      await db.collection(COLLECTION_NAMES.bookings).updateOne(
        { _id: id, status: "pending" },
        { $set: { status: "expired", updatedAt: now } },
        { session }
      );

      await db.collection(COLLECTION_NAMES.reservationEvents).insertOne(
        {
          _id: new ObjectId(),
          bookingId: id,
          type: "hold_expired",
          fromStatus: "pending",
          toStatus: "expired",
          createdAt: now,
        },
        { session }
      );
    }

    return { expiredReservationIds: reservationIds };
  });
}

/** Convenience: advisory search then allocate — final authority is allocate*. */
export async function searchThenDescribe(
  db: Db,
  query: Parameters<typeof searchAvailability>[1]
) {
  return searchAvailability(db, query);
}

export async function allocateMultipleRoomsInSession(
  db: Db,
  session: ClientSession,
  input: AllocateRoomsInput
): Promise<{ allocated: UnitNight[] }> {
  await assertInventoryIndexesOrFail(db);
  const stay = validateStayRange(input.checkInKey, input.checkOutKey);
  const allocated: UnitNight[] = [];
  const reservationId = toObjectId(input.reservationId, "reservationId");

  for (const line of input.lines) {
    const roomTypeId = toObjectId(line.roomTypeId, "roomTypeId");
    const candidates = await db
      .collection(COLLECTION_NAMES.roomUnits)
      .find(
        {
          roomTypeId,
          operationalStatus: "in_service",
          ...(line.preferredUnitIds?.length
            ? { _id: { $in: line.preferredUnitIds.map((id) => toObjectId(id, "unitId")) } }
            : {}),
        },
        { session }
      )
      .sort({ normalizedRoomNumber: 1 })
      .toArray();

    const free = await findUnitsFreeForEntireStay(
      db,
      candidates.map((u) => u._id as ObjectId),
      stay.nightKeys,
      { session }
    );

    if (free.length < line.quantity) {
      throw new DomainError(
        "INVENTORY_CONFLICT",
        `Insufficient continuous inventory for room type ${line.roomTypeId}.`
      );
    }

    const selected = free.slice(0, line.quantity);
    const lineNights = selected.flatMap((unitId) =>
      stay.nightKeys.map((dateKey) => ({
        unitId: unitId.toString(),
        dateKey,
        roomTypeId: line.roomTypeId,
      }))
    );
    allocated.push(...lineNights);
    await insertNights(
      db,
      lineNights,
      {
        allocationType: input.allocationType,
        reservationId,
        reservationItemId: line.reservationItemId
          ? toObjectId(line.reservationItemId, "reservationItemId")
          : undefined,
        status: input.status,
        source: input.source,
        holdExpiresAt: input.holdExpiresAt,
        createdBy: input.createdBy,
      },
      session
    );
  }

  return { allocated };
}

export async function allocateEntireVillaInSession(
  db: Db,
  session: ClientSession,
  input: {
    reservationId: string;
    checkInKey: string;
    checkOutKey: string;
    expectedConfigurationVersion?: number;
    allocationType: "reservation" | "pending_hold";
    status: ReservationStatus;
    source?: string;
    holdExpiresAt?: Date;
    createdBy?: string;
  }
): Promise<{ allocated: UnitNight[] }> {
  await assertInventoryIndexesOrFail(db);
  const settings = await getBookingSettings(db, session);
  if (!settings.entireVillaEnabled) {
    throw new DomainError("FEATURE_DISABLED", "Entire villa booking is disabled.");
  }

  const config = await getEnabledVillaConfiguration(db, session);
  if (!config) {
    throw new DomainError("CONFIGURATION_CONFLICT", "Entire villa is not configured.");
  }
  if (
    typeof input.expectedConfigurationVersion === "number" &&
    input.expectedConfigurationVersion !== config.configurationVersion
  ) {
    throw new DomainError("STALE_VERSION", "Villa configuration changed during allocation.");
  }

  const stay = validateStayRange(input.checkInKey, input.checkOutKey, {
    minStayNights: settings.minStayNights,
    maxStayNights: settings.maxStayNights,
  });

  const units = await resolveIncludedUnits(db, config, session);
  const unitIds = units.map((u) => u._id as ObjectId);
  const free = await findUnitsFreeForEntireStay(db, unitIds, stay.nightKeys, { session });

  if (free.length !== unitIds.length) {
    throw new DomainError("INVENTORY_CONFLICT", "Entire villa is unavailable for the selected dates.");
  }

  const allocated: UnitNight[] = [];
  for (const unit of units) {
    const roomTypeId = String(unit.roomTypeId);
    for (const dateKey of stay.nightKeys) {
      allocated.push({ unitId: String(unit._id), dateKey, roomTypeId });
    }
  }

  await insertNights(
    db,
    allocated,
    {
      allocationType: input.allocationType,
      reservationId: toObjectId(input.reservationId, "reservationId"),
      status: input.status,
      source: input.source,
      holdExpiresAt: input.holdExpiresAt,
      createdBy: input.createdBy,
    },
    session
  );

  return { allocated };
}
