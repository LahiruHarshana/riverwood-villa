import { ObjectId, type ClientSession, type Db } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import type { CalendarRestrictionDocument, RestrictionEventDocument } from "@/lib/domain/calendar/types";
import { validateRestrictionValues } from "@/lib/domain/calendar/restrictions";
import { DomainError } from "@/lib/domain/errors";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { parseStayDate } from "@/lib/services/stay-dates";
import {
  restrictionListQuerySchema,
  restrictionWriteSchema,
  type RestrictionWriteInput,
} from "@/lib/validation/calendar";

function toObjectId(id: string, label = "id"): ObjectId {
  if (!ObjectId.isValid(id)) throw new DomainError("VALIDATION_ERROR", `Invalid ${label}.`);
  return new ObjectId(id);
}

export function serializeRestriction(doc: CalendarRestrictionDocument) {
  return {
    id: doc._id.toString(),
    roomTypeId: doc.roomTypeId?.toString() ?? null,
    villaConfigurationId: doc.villaConfigurationId?.toString() ?? null,
    ratePlanId: doc.ratePlanId?.toString() ?? null,
    startDate: doc.startDate,
    endDate: doc.endDate,
    minStay: doc.minStay,
    maxStay: doc.maxStay,
    closedToArrival: doc.closedToArrival,
    closedToDeparture: doc.closedToDeparture,
    stopSell: doc.stopSell,
    priority: doc.priority,
    lifecycleStatus: doc.lifecycleStatus,
    internalNotes: doc.internalNotes,
    version: doc.version,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    createdBy: doc.createdBy,
    updatedBy: doc.updatedBy,
  };
}

function assertRange(startDate: string, endDate: string) {
  parseStayDate(startDate);
  parseStayDate(endDate);
  if (endDate < startDate) {
    throw new DomainError("VALIDATION_ERROR", "Restriction end date must be on or after the start date.");
  }
}

async function mergeRestriction(
  db: Db,
  existing: CalendarRestrictionDocument | null,
  input: RestrictionWriteInput,
  actorUid: string
): Promise<CalendarRestrictionDocument> {
  const settings = await getBookingSettings(db);
  assertRange(input.startDate, input.endDate);
  validateRestrictionValues({
    minStay: input.minStay,
    maxStay: input.maxStay,
    globalMaxStayNights: settings.maxStayNights,
  });
  if (!input.roomTypeId && !input.villaConfigurationId && !input.ratePlanId) {
    throw new DomainError("VALIDATION_ERROR", "Select a room type, villa configuration, or rate plan.");
  }
  const now = new Date();
  return {
    _id: existing?._id || new ObjectId(),
    roomTypeId: input.roomTypeId ? toObjectId(input.roomTypeId, "roomTypeId") : null,
    villaConfigurationId: input.villaConfigurationId
      ? toObjectId(input.villaConfigurationId, "villaConfigurationId")
      : null,
    ratePlanId: input.ratePlanId ? toObjectId(input.ratePlanId, "ratePlanId") : null,
    startDate: input.startDate,
    endDate: input.endDate,
    minStay: input.minStay,
    maxStay: input.maxStay,
    closedToArrival: input.closedToArrival,
    closedToDeparture: input.closedToDeparture,
    stopSell: input.stopSell,
    priority: input.priority,
    lifecycleStatus: input.lifecycleStatus,
    internalNotes: input.internalNotes,
    version: existing ? existing.version : 0,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    createdBy: existing?.createdBy || actorUid,
    updatedBy: actorUid,
  };
}

async function recordEvent(
  db: Db,
  restrictionId: ObjectId,
  action: string,
  actorUid: string,
  before: unknown,
  after: unknown,
  session?: ClientSession
) {
  await db.collection<RestrictionEventDocument>(COLLECTION_NAMES.restrictionEvents).insertOne(
    {
      _id: new ObjectId(),
      restrictionId,
      action,
      actorUid,
      before,
      after,
      createdAt: new Date(),
    },
    { session }
  );
}

export async function listRestrictions(db: Db, rawQuery: unknown = {}) {
  const query = restrictionListQuerySchema.parse(rawQuery);
  const filter: Record<string, unknown> = {};
  if (query.lifecycleStatus && query.lifecycleStatus !== "all") filter.lifecycleStatus = query.lifecycleStatus;
  else if (!query.lifecycleStatus) filter.lifecycleStatus = { $ne: "archived" };
  if (query.roomTypeId) filter.roomTypeId = toObjectId(query.roomTypeId, "roomTypeId");
  if (query.ratePlanId) filter.ratePlanId = toObjectId(query.ratePlanId, "ratePlanId");
  if (query.startDate || query.endDate) {
    filter.startDate = query.endDate ? { $lte: query.endDate } : undefined;
    filter.endDate = query.startDate ? { $gte: query.startDate } : undefined;
    if (!filter.startDate) delete filter.startDate;
    if (!filter.endDate) delete filter.endDate;
  }
  const docs = await db
    .collection<CalendarRestrictionDocument>(COLLECTION_NAMES.restrictions)
    .find(filter)
    .sort({ startDate: 1, priority: -1 })
    .toArray();
  return docs.map(serializeRestriction);
}

export async function loadActiveRestrictions(db: Db, startDate: string, endDate: string) {
  return db
    .collection<CalendarRestrictionDocument>(COLLECTION_NAMES.restrictions)
    .find({
      lifecycleStatus: "active",
      startDate: { $lte: endDate },
      endDate: { $gte: startDate },
    })
    .toArray();
}

export async function createRestriction(db: Db, raw: unknown, actorUid: string) {
  const input = restrictionWriteSchema.parse(raw);
  const doc = await mergeRestriction(db, null, input, actorUid);
  await db.collection<CalendarRestrictionDocument>(COLLECTION_NAMES.restrictions).insertOne(doc);
  await recordEvent(db, doc._id, "created", actorUid, null, serializeRestriction(doc));
  return serializeRestriction(doc);
}

export async function updateRestriction(db: Db, id: string, raw: unknown, actorUid: string) {
  const input = restrictionWriteSchema.parse(raw);
  const existing = await db
    .collection<CalendarRestrictionDocument>(COLLECTION_NAMES.restrictions)
    .findOne({ _id: toObjectId(id) });
  if (!existing) throw new DomainError("NOT_FOUND", "Restriction was not found.");
  if (input.version != null && input.version !== existing.version) {
    throw new DomainError("STALE_VERSION", "This restriction was updated by someone else. Reload and try again.");
  }
  const next = await mergeRestriction(db, existing, input, actorUid);
  next.version = existing.version + 1;
  const result = await db.collection<CalendarRestrictionDocument>(COLLECTION_NAMES.restrictions).replaceOne(
    { _id: existing._id, version: existing.version },
    next
  );
  if (!result.matchedCount) {
    throw new DomainError("STALE_VERSION", "This restriction was updated by someone else. Reload and try again.");
  }
  await recordEvent(db, next._id, "updated", actorUid, serializeRestriction(existing), serializeRestriction(next));
  return serializeRestriction(next);
}

export async function archiveRestriction(db: Db, id: string, actorUid: string, version?: number) {
  const existing = await db
    .collection<CalendarRestrictionDocument>(COLLECTION_NAMES.restrictions)
    .findOne({ _id: toObjectId(id) });
  if (!existing) throw new DomainError("NOT_FOUND", "Restriction was not found.");
  if (version != null && version !== existing.version) {
    throw new DomainError("STALE_VERSION", "This restriction was updated by someone else. Reload and try again.");
  }
  const next: CalendarRestrictionDocument = {
    ...existing,
    lifecycleStatus: "archived",
    version: existing.version + 1,
    updatedAt: new Date(),
    updatedBy: actorUid,
  };
  const result = await db.collection<CalendarRestrictionDocument>(COLLECTION_NAMES.restrictions).replaceOne(
    { _id: existing._id, version: existing.version },
    next
  );
  if (!result.matchedCount) {
    throw new DomainError("STALE_VERSION", "This restriction was updated by someone else. Reload and try again.");
  }
  await recordEvent(db, next._id, "archived", actorUid, serializeRestriction(existing), serializeRestriction(next));
  return serializeRestriction(next);
}
