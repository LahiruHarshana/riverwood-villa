import { ObjectId, type ClientSession, type Db } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import type { VillaConfigurationDocument } from "@/lib/domain/inventory/types";
import { villaConfigurationSchema } from "@/lib/validation/inventory";

function toObjectId(id: string, label = "id"): ObjectId {
  if (!ObjectId.isValid(id)) throw new DomainError("VALIDATION_ERROR", `Invalid ${label}.`);
  return new ObjectId(id);
}

export async function getVillaConfiguration(
  db: Db,
  session?: ClientSession
): Promise<VillaConfigurationDocument | null> {
  return db.collection<VillaConfigurationDocument>(COLLECTION_NAMES.villaConfigurations).findOne(
    {},
    { session, sort: { updatedAt: -1 } }
  );
}

export async function getEnabledVillaConfiguration(
  db: Db,
  session?: ClientSession
): Promise<VillaConfigurationDocument | null> {
  const config = await getVillaConfiguration(db, session);
  if (!config || !config.enabled) return null;
  if (!config.mappingApproved) return null;
  if (!config.includedUnitIds?.length) return null;
  return config;
}

async function assertUnitsExist(db: Db, unitIds: ObjectId[], session?: ClientSession): Promise<void> {
  const count = await db.collection(COLLECTION_NAMES.roomUnits).countDocuments(
    { _id: { $in: unitIds } },
    { session }
  );
  if (count !== unitIds.length) {
    throw new DomainError("VALIDATION_ERROR", "One or more included physical units do not exist.");
  }
}

async function findFutureVillaReservations(
  db: Db,
  session?: ClientSession
): Promise<Array<{ _id: ObjectId; checkOutKey?: string }>> {
  const today = new Date().toISOString().slice(0, 10);
  return db
    .collection(COLLECTION_NAMES.bookings)
    .find(
      {
        bookingMode: "entire_villa",
        status: { $in: ["pending", "confirmed", "checked_in"] },
        $or: [{ checkOutKey: { $gte: today } }, { checkOut: { $gte: new Date(`${today}T00:00:00.000Z`) } }],
      },
      { session, projection: { _id: 1, checkOutKey: 1 } }
    )
    .toArray() as Promise<Array<{ _id: ObjectId; checkOutKey?: string }>>;
}

/**
 * Rejects config changes that would shrink included units while future exclusive villa
 * reservations exist (conservative default).
 */
export async function upsertVillaConfiguration(
  db: Db,
  input: unknown,
  actorUid?: string,
  session?: ClientSession
): Promise<VillaConfigurationDocument> {
  const data = villaConfigurationSchema.parse(input);
  const uniqueIncluded = [...new Set(data.includedUnitIds)];
  const uniqueExcluded = [...new Set(data.excludedUnitIds || [])];

  if (uniqueIncluded.length !== data.includedUnitIds.length) {
    throw new DomainError("VALIDATION_ERROR", "Duplicate included unit IDs are not allowed.");
  }

  if (data.enabled && uniqueIncluded.length === 0) {
    throw new DomainError("VALIDATION_ERROR", "Enabled villa configuration requires included units.");
  }

  const includedUnitIds = uniqueIncluded.map((id) => toObjectId(id, "includedUnitId"));
  const excludedUnitIds = uniqueExcluded.map((id) => toObjectId(id, "excludedUnitId"));
  await assertUnitsExist(db, includedUnitIds, session);

  const existing = await getVillaConfiguration(db, session);

  if (existing && typeof data.configurationVersion === "number") {
    if (data.configurationVersion !== existing.configurationVersion) {
      throw new DomainError("STALE_VERSION", "Villa configuration was modified by another process.");
    }
  }

  if (existing?.enabled || data.enabled) {
    const future = await findFutureVillaReservations(db, session);
    if (future.length > 0) {
      const prev = new Set((existing?.includedUnitIds || []).map((id) => id.toString()));
      const next = new Set(uniqueIncluded);
      const removed = [...prev].filter((id) => !next.has(id));
      if (removed.length > 0 || (existing?.enabled && !data.enabled)) {
        throw new DomainError(
          "CONFIGURATION_CONFLICT",
          "Cannot change villa included units or disable villa while future exclusive villa reservations exist.",
          { details: { futureReservationCount: future.length, removedUnitIds: removed } }
        );
      }
    }
  }

  const now = new Date();
  const doc: VillaConfigurationDocument = {
    _id: existing?._id || new ObjectId(),
    name: data.name,
    slug: data.slug,
    publicDisplayName: data.publicDisplayName,
    description: data.description,
    enabled: data.enabled,
    includedUnitIds,
    excludedUnitIds,
    maxGuests: data.maxGuests,
    maxAdults: data.maxAdults,
    maxChildren: data.maxChildren,
    maxInfants: data.maxInfants,
    configurationVersion: (existing?.configurationVersion || 0) + 1,
    mappingApproved: data.mappingApproved,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    createdBy: existing?.createdBy || actorUid,
    updatedBy: actorUid,
  };

  await db.collection(COLLECTION_NAMES.villaConfigurations).replaceOne(
    { _id: doc._id },
    doc,
    { upsert: true, session }
  );

  return doc;
}

export async function resolveIncludedUnits(
  db: Db,
  config: VillaConfigurationDocument,
  session?: ClientSession
) {
  const excluded = new Set((config.excludedUnitIds || []).map((id) => id.toString()));
  const ids = config.includedUnitIds.filter((id) => !excluded.has(id.toString()));

  const units = await db
    .collection(COLLECTION_NAMES.roomUnits)
    .find(
      {
        _id: { $in: ids },
        operationalStatus: "in_service",
      },
      { session }
    )
    .toArray();

  if (units.length !== ids.length) {
    throw new DomainError(
      "CONFIGURATION_CONFLICT",
      "Villa configuration references units that are missing or out of service."
    );
  }

  return units;
}
