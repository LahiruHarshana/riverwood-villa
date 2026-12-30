import type { Db } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";

export const INVENTORY_NIGHTS_UNIQUE_NAME = "uniq_active_unitId_dateKey";

/**
 * Idempotent V2 index setup. Call only for isolated DBs or explicit activation tooling.
 * Do NOT call from ensureMongoIndexes() while INVENTORY_V2 is disabled for app traffic.
 */
export async function ensureInventoryV2Indexes(db: Db): Promise<void> {
  const inventory = db.collection(COLLECTION_NAMES.inventoryNights);
  const units = db.collection(COLLECTION_NAMES.roomUnits);
  const items = db.collection(COLLECTION_NAMES.reservationItems);
  const events = db.collection(COLLECTION_NAMES.reservationEvents);
  const villa = db.collection(COLLECTION_NAMES.villaConfigurations);
  const idem = db.collection(COLLECTION_NAMES.idempotencyKeys);

  await Promise.all([
    inventory.createIndex(
      { unitId: 1, dateKey: 1 },
      {
        unique: true,
        name: INVENTORY_NIGHTS_UNIQUE_NAME,
        partialFilterExpression: { active: true },
      }
    ),
    inventory.createIndex({ dateKey: 1, active: 1, roomTypeId: 1 }),
    inventory.createIndex({ reservationId: 1, active: 1 }),
    inventory.createIndex({ holdExpiresAt: 1, active: 1, allocationType: 1 }),
    inventory.createIndex({ allocationType: 1, dateKey: 1, active: 1 }),
    inventory.createIndex({ source: 1, externalUid: 1, active: 1 }),
    inventory.createIndex({ blockId: 1 }),

    units.createIndex({ normalizedRoomNumber: 1 }, { unique: true }),
    units.createIndex({ roomTypeId: 1, operationalStatus: 1 }),

    items.createIndex({ bookingId: 1 }),
    items.createIndex({ roomTypeId: 1 }),
    events.createIndex({ bookingId: 1, createdAt: -1 }),
    villa.createIndex({ enabled: 1 }),
    idem.createIndex({ key: 1 }, { unique: true }),
    idem.createIndex({ expiresAt: 1 }),
  ]);
}

export type IndexVerification = {
  ok: boolean;
  missing: string[];
  details: Array<{ name: string; key: Record<string, number>; unique?: boolean; partial?: unknown }>;
};

export async function verifyInventoryV2Indexes(db: Db): Promise<IndexVerification> {
  const exists = await db
    .listCollections({ name: COLLECTION_NAMES.inventoryNights }, { nameOnly: true })
    .toArray();
  if (!exists.length) {
    return {
      ok: false,
      missing: [INVENTORY_NIGHTS_UNIQUE_NAME, "roomUnits.normalizedRoomNumber:unique"],
      details: [],
    };
  }
  const indexes = await db.collection(COLLECTION_NAMES.inventoryNights).indexes();
  const details = indexes.map((idx) => ({
    name: String(idx.name),
    key: idx.key as Record<string, number>,
    unique: Boolean(idx.unique),
    partial: idx.partialFilterExpression,
  }));

  const uniq = details.find((d) => d.name === INVENTORY_NIGHTS_UNIQUE_NAME);
  const missing: string[] = [];

  if (!uniq) {
    missing.push(INVENTORY_NIGHTS_UNIQUE_NAME);
  } else {
    if (!uniq.unique) missing.push(`${INVENTORY_NIGHTS_UNIQUE_NAME}:unique`);
    if (uniq.key.unitId !== 1 || uniq.key.dateKey !== 1) {
      missing.push(`${INVENTORY_NIGHTS_UNIQUE_NAME}:key`);
    }
    const partial = uniq.partial as { active?: boolean } | undefined;
    if (!partial || partial.active !== true) {
      missing.push(`${INVENTORY_NIGHTS_UNIQUE_NAME}:partialFilter`);
    }
  }

  const unitCollectionExists = await db
    .listCollections({ name: COLLECTION_NAMES.roomUnits }, { nameOnly: true })
    .toArray();
  if (!unitCollectionExists.length) {
    missing.push("roomUnits.normalizedRoomNumber:unique");
    return { ok: false, missing, details };
  }
  const unitIndexes = await db.collection(COLLECTION_NAMES.roomUnits).indexes();
  const hasNorm = unitIndexes.some((i) => i.key && (i.key as { normalizedRoomNumber?: number }).normalizedRoomNumber === 1 && i.unique);
  if (!hasNorm) missing.push("roomUnits.normalizedRoomNumber:unique");

  return { ok: missing.length === 0, missing, details };
}

export async function assertInventoryIndexesOrFail(db: Db): Promise<void> {
  const result = await verifyInventoryV2Indexes(db);
  if (!result.ok) {
    throw new DomainError(
      "INDEX_MISSING",
      `Mandatory inventory indexes missing: ${result.missing.join(", ")}`,
      { details: result }
    );
  }
}
