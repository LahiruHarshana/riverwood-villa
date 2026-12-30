import { MongoServerError, ObjectId, type ClientSession, type Db } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { assertCurrency } from "@/lib/domain/money/money";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import { dateKeysInclusive } from "@/lib/domain/dynamic-pricing/dates";
import { assertNoAmbiguousSeasonConflicts } from "@/lib/domain/dynamic-pricing/seasons";
import {
  serializeDailyRate,
  serializeOccupancyRule,
  serializeSeasonalRate,
  serializeWeekendPricing,
} from "@/lib/domain/dynamic-pricing/serializers";
import type {
  DailyRateDocument,
  DailyRateEventDocument,
  DynamicPricingLifecycle,
  DynamicPricingLockDocument,
  OccupancyRuleDocument,
  OccupancyRuleEventDocument,
  SeasonalRateDocument,
  SeasonalRateEventDocument,
  WeekendPricingDocument,
  WeekendPricingEventDocument,
} from "@/lib/domain/dynamic-pricing/types";
import { DYNAMIC_PRICING_LIMITS } from "@/lib/domain/dynamic-pricing/types";
import { parseMajorAmountToMinor, percentToBps, assertPositiveNightlyMinor, assertSafeMinor } from "@/lib/domain/rate-plans/money";
import { normalizeRatePlanCode, slugCodeFromName } from "@/lib/domain/rate-plans/normalize";
import { parseStayDate } from "@/lib/services/stay-dates";
import {
  dailyRateRemoveSchema,
  dailyRateWriteSchema,
  occupancyRuleWriteSchema,
  seasonalRateWriteSchema,
  weekendPricingWriteSchema,
  type DailyRateWriteInput,
  type OccupancyRuleWriteInput,
  type SeasonalRateWriteInput,
} from "@/lib/validation/dynamic-pricing";

function toObjectId(id: string, label = "id"): ObjectId {
  if (!ObjectId.isValid(id)) throw new DomainError("VALIDATION_ERROR", `Invalid ${label}.`);
  return new ObjectId(id);
}

async function withTransaction<T>(db: Db, fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = db.client.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result as T;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    const message = error instanceof Error ? error.message : "";
    if (/Transaction numbers|replica set|IllegalOperation/i.test(message)) {
      throw new DomainError("TRANSACTION_UNAVAILABLE", "Dynamic pricing updates require MongoDB transactions.");
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

async function bumpLock(db: Db, session: ClientSession): Promise<void> {
  await db.collection<DynamicPricingLockDocument>(COLLECTION_NAMES.dynamicPricingLock).updateOne(
    { _id: "rules" },
    { $inc: { version: 1 }, $set: { updatedAt: new Date() }, $setOnInsert: { _id: "rules" } },
    { upsert: true, session }
  );
}

function resolveAmount(
  minor: number | null | undefined,
  major: number | null | undefined,
  currency: SupportedCurrency
): number | null {
  if (typeof minor === "number") return minor;
  if (typeof major === "number") return parseMajorAmountToMinor(major, currency);
  return null;
}

function assertDateRange(startDate: string, endDate: string) {
  parseStayDate(startDate);
  parseStayDate(endDate);
  if (endDate < startDate) {
    throw new DomainError("VALIDATION_ERROR", "Season end date must be on or after the start date.");
  }
}

function assertAdjustment(input: {
  adjustmentType: SeasonalRateDocument["adjustmentType"];
  adjustmentDirection: SeasonalRateDocument["adjustmentDirection"];
  amountMinor: number | null;
  percentBps: number | null;
}) {
  if (input.adjustmentType === "fixed_nightly") {
    if (input.amountMinor == null) throw new DomainError("VALIDATION_ERROR", "Fixed nightly amount is required.");
    assertPositiveNightlyMinor(input.amountMinor, "Fixed nightly amount");
    return;
  }
  if (input.adjustmentType === "percent") {
    if (!input.adjustmentDirection || input.percentBps == null || input.percentBps <= 0) {
      throw new DomainError("INVALID_ADJUSTMENT", "Percentage adjustments require a direction and a value greater than zero.");
    }
    return;
  }
  if (!input.adjustmentDirection || input.amountMinor == null) {
    throw new DomainError("INVALID_ADJUSTMENT", "Fixed amount adjustments require a direction and amount.");
  }
  assertPositiveNightlyMinor(input.amountMinor, "Fixed adjustment");
}

async function assertRoomsExist(db: Db, ids: string[], session?: ClientSession) {
  if (!ids.length) return;
  const objectIds = ids.map((id) => toObjectId(id, "roomTypeId"));
  const count = await db.collection(roomsCollectionName()).countDocuments({ _id: { $in: objectIds } }, { session });
  if (count !== objectIds.length) {
    throw new DomainError("MISSING_ROOM_TYPE", "One or more selected room types do not exist.");
  }
}

export async function loadActivePricingRules(db: Db) {
  const [seasons, dailyRates, weekend, occupancy] = await Promise.all([
    db.collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates).find({ lifecycleStatus: "active" }).toArray(),
    db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).find({}).toArray(),
    db.collection<WeekendPricingDocument>(COLLECTION_NAMES.weekendPricing).findOne({ _id: "default" }),
    db.collection<OccupancyRuleDocument>(COLLECTION_NAMES.occupancyRules).find({ lifecycleStatus: "active" }).toArray(),
  ]);
  return { seasons, dailyRates, weekend, occupancy };
}

export function selectOccupancyRule(
  rules: OccupancyRuleDocument[],
  input: { roomTypeId?: string | null; villaConfigurationId?: string | null; ratePlanId: string }
): OccupancyRuleDocument | null {
  const planSpecific = rules.find((rule) => {
    if (rule.ratePlanId && rule.ratePlanId.toString() !== input.ratePlanId) return false;
    if (input.villaConfigurationId) return rule.villaConfigurationId?.toString() === input.villaConfigurationId;
    return rule.roomTypeId?.toString() === input.roomTypeId;
  });
  if (planSpecific?.ratePlanId) return planSpecific;
  return (
    rules.find((rule) => {
      if (rule.ratePlanId) return false;
      if (input.villaConfigurationId) return rule.villaConfigurationId?.toString() === input.villaConfigurationId;
      return rule.roomTypeId?.toString() === input.roomTypeId;
    }) ||
    planSpecific ||
    null
  );
}

export async function listSeasonalRates(
  db: Db,
  query: { search?: string; lifecycleStatus?: string; roomTypeId?: string }
) {
  const filter: Record<string, unknown> = {};
  if (query.lifecycleStatus && query.lifecycleStatus !== "all") filter.lifecycleStatus = query.lifecycleStatus;
  if (query.roomTypeId) filter.applicableRoomTypeIds = toObjectId(query.roomTypeId, "roomTypeId");
  if (query.search) {
    filter.$or = [
      { name: { $regex: query.search, $options: "i" } },
      { code: { $regex: query.search, $options: "i" } },
    ];
  }
  const docs = await db
    .collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates)
    .find(filter)
    .sort({ priority: -1, startDate: 1 })
    .toArray();
  return docs.map(serializeSeasonalRate);
}

export async function getSeasonalRate(db: Db, id: string) {
  const doc = await db.collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates).findOne({ _id: toObjectId(id) });
  if (!doc) throw new DomainError("NOT_FOUND", "Seasonal rate was not found.");
  const events = await db
    .collection<SeasonalRateEventDocument>(COLLECTION_NAMES.seasonalRateEvents)
    .find({ seasonalRateId: doc._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();
  return {
    season: serializeSeasonalRate(doc),
    events: events.map((event) => ({
      id: event._id.toString(),
      action: event.action,
      actorUid: event.actorUid,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}

function mergeSeason(existing: SeasonalRateDocument | null, input: SeasonalRateWriteInput, actorUid: string): SeasonalRateDocument {
  const currency = assertCurrency(input.currency || existing?.currency || "USD");
  const name = (input.name ?? existing?.name ?? "").trim();
  if (!name) throw new DomainError("VALIDATION_ERROR", "Season name is required.");
  if (name.length > DYNAMIC_PRICING_LIMITS.maxNameLength) {
    throw new DomainError("VALIDATION_ERROR", "Season name is too long.");
  }
  const code = (input.code || existing?.code || slugCodeFromName(name)).trim();
  const startDate = input.startDate || existing?.startDate;
  const endDate = input.endDate || existing?.endDate;
  if (!startDate || !endDate) throw new DomainError("VALIDATION_ERROR", "Season start and end dates are required.");
  assertDateRange(startDate, endDate);
  const amountMinor = resolveAmount(input.amountMinor ?? existing?.amountMinor ?? null, input.amountMajor, currency);
  const percentBps =
    input.percentBps ?? (typeof input.percent === "number" ? percentToBps(input.percent) : existing?.percentBps ?? null);
  const adjustmentType = input.adjustmentType || existing?.adjustmentType || "fixed_nightly";
  const adjustmentDirection = input.adjustmentDirection ?? existing?.adjustmentDirection ?? null;
  assertAdjustment({ adjustmentType, adjustmentDirection, amountMinor, percentBps });
  const applicableRoomTypeIds = (input.applicableRoomTypeIds?.length
    ? input.applicableRoomTypeIds
    : existing?.applicableRoomTypeIds.map((id) => id.toString()) || []
  ).map((id) => toObjectId(id, "roomTypeId"));
  const appliesToEntireVilla = input.appliesToEntireVilla ?? existing?.appliesToEntireVilla ?? false;
  if (!applicableRoomTypeIds.length && !appliesToEntireVilla) {
    throw new DomainError("VALIDATION_ERROR", "Select at least one room type or the entire villa.");
  }
  const now = new Date();
  return {
    _id: existing?._id || new ObjectId(),
    name,
    code,
    normalizedCode: normalizeRatePlanCode(code),
    startDate,
    endDate,
    applicableRoomTypeIds,
    applicableRatePlanIds: (input.applicableRatePlanIds?.length
      ? input.applicableRatePlanIds
      : existing?.applicableRatePlanIds.map((id) => id.toString()) || []
    ).map((id) => toObjectId(id, "ratePlanId")),
    appliesToEntireVilla,
    villaConfigurationId: input.villaConfigurationId
      ? toObjectId(input.villaConfigurationId, "villaConfigurationId")
      : existing?.villaConfigurationId ?? null,
    adjustmentType,
    adjustmentDirection,
    amountMinor,
    percentBps,
    currency,
    priority: input.priority ?? existing?.priority ?? 0,
    lifecycleStatus: (input.lifecycleStatus || existing?.lifecycleStatus || "draft") as DynamicPricingLifecycle,
    internalNotes: input.internalNotes ?? existing?.internalNotes ?? "",
    version: existing ? existing.version : 0,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    createdBy: existing?.createdBy || actorUid,
    updatedBy: actorUid,
  };
}

export async function createSeasonalRate(db: Db, raw: unknown, actorUid: string) {
  const input = seasonalRateWriteSchema.parse(raw);
  const doc = mergeSeason(null, input, actorUid);
  await assertRoomsExist(db, doc.applicableRoomTypeIds.map((id) => id.toString()));
  try {
    await withTransaction(db, async (session) => {
      await bumpLock(db, session);
      const existing = await db.collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates).find({}, { session }).toArray();
      assertNoAmbiguousSeasonConflicts(doc, existing);
      await db.collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates).insertOne(doc, { session });
      await db.collection<SeasonalRateEventDocument>(COLLECTION_NAMES.seasonalRateEvents).insertOne(
        {
          _id: new ObjectId(),
          seasonalRateId: doc._id,
          action: "created",
          actorUid,
          before: null,
          after: serializeSeasonalRate(doc),
          createdAt: new Date(),
        },
        { session }
      );
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new DomainError("DUPLICATE_CODE", "A seasonal rate with this internal code already exists.");
    }
    throw error;
  }
  return serializeSeasonalRate(doc);
}

export async function updateSeasonalRate(db: Db, id: string, raw: unknown, actorUid: string) {
  const input = seasonalRateWriteSchema.parse(raw);
  return withTransaction(db, async (session) => {
    await bumpLock(db, session);
    const existing = await db.collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates).findOne(
      { _id: toObjectId(id) },
      { session }
    );
    if (!existing) throw new DomainError("NOT_FOUND", "Seasonal rate was not found.");
    if (input.version != null && input.version !== existing.version) {
      throw new DomainError("STALE_VERSION", "This seasonal rate was updated by someone else. Reload and try again.");
    }
    const next = mergeSeason(existing, { ...input, lifecycleStatus: input.lifecycleStatus || existing.lifecycleStatus }, actorUid);
    next.version = existing.version + 1;
    await assertRoomsExist(db, next.applicableRoomTypeIds.map((item) => item.toString()), session);
    const others = await db
      .collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates)
      .find({ _id: { $ne: existing._id } }, { session })
      .toArray();
    assertNoAmbiguousSeasonConflicts(next, others);
    const result = await db.collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates).replaceOne(
      { _id: existing._id, version: existing.version },
      next,
      { session }
    );
    if (!result.matchedCount) {
      throw new DomainError("STALE_VERSION", "This seasonal rate was updated by someone else. Reload and try again.");
    }
    await db.collection<SeasonalRateEventDocument>(COLLECTION_NAMES.seasonalRateEvents).insertOne(
      {
        _id: new ObjectId(),
        seasonalRateId: next._id,
        action: "updated",
        actorUid,
        before: serializeSeasonalRate(existing),
        after: serializeSeasonalRate(next),
        createdAt: new Date(),
      },
      { session }
    );
    return serializeSeasonalRate(next);
  });
}

export async function setSeasonalRateStatus(
  db: Db,
  id: string,
  status: DynamicPricingLifecycle,
  actorUid: string,
  version?: number
) {
  const existing = await db.collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates).findOne({ _id: toObjectId(id) });
  if (!existing) throw new DomainError("NOT_FOUND", "Seasonal rate was not found.");
  return updateSeasonalRate(db, id, { ...serializeSeasonalRate(existing), lifecycleStatus: status, version: version ?? existing.version }, actorUid);
}

export async function listDailyRates(
  db: Db,
  query: { search?: string; roomTypeId?: string; ratePlanId?: string; startDate?: string; endDate?: string }
) {
  const filter: Record<string, unknown> = {};
  if (query.roomTypeId) filter.roomTypeId = toObjectId(query.roomTypeId, "roomTypeId");
  if (query.ratePlanId) filter.ratePlanId = toObjectId(query.ratePlanId, "ratePlanId");
  if (query.startDate || query.endDate) {
    filter.dateKey = {
      ...(query.startDate ? { $gte: query.startDate } : {}),
      ...(query.endDate ? { $lte: query.endDate } : {}),
    };
  }
  const docs = await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).find(filter).sort({ dateKey: 1 }).toArray();
  return docs.map(serializeDailyRate);
}

async function upsertDailyRateDoc(
  db: Db,
  session: ClientSession,
  input: DailyRateWriteInput,
  dateKey: string,
  actorUid: string
) {
  const currency = assertCurrency(input.currency || "USD");
  const amountMinor = resolveAmount(input.amountMinor, input.amountMajor, currency);
  if (amountMinor == null) throw new DomainError("VALIDATION_ERROR", "Daily override amount is required.");
  assertPositiveNightlyMinor(amountMinor, "Daily override");
  if (!input.roomTypeId && !input.villaConfigurationId) {
    throw new DomainError("VALIDATION_ERROR", "Select a room type or the entire villa.");
  }
  const roomTypeId = input.roomTypeId ? toObjectId(input.roomTypeId, "roomTypeId") : null;
  const villaConfigurationId = input.villaConfigurationId ? toObjectId(input.villaConfigurationId, "villaConfigurationId") : null;
  const ratePlanId = toObjectId(input.ratePlanId, "ratePlanId");
  const existing = await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).findOne(
    { roomTypeId, villaConfigurationId, ratePlanId, dateKey },
    { session }
  );
  if (existing && input.version != null && input.version !== existing.version) {
    throw new DomainError("STALE_VERSION", "This daily override was updated by someone else. Reload and try again.");
  }
  const now = new Date();
  const doc: DailyRateDocument = {
    _id: existing?._id || new ObjectId(),
    roomTypeId,
    villaConfigurationId,
    ratePlanId,
    dateKey,
    amountMinor,
    currency,
    internalNotes: input.internalNotes || existing?.internalNotes || "",
    version: existing ? existing.version + 1 : 0,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    createdBy: existing?.createdBy || actorUid,
    updatedBy: actorUid,
  };
  if (existing) {
    const result = await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).replaceOne(
      { _id: existing._id, version: existing.version },
      doc,
      { session }
    );
    if (!result.matchedCount) {
      throw new DomainError("STALE_VERSION", "This daily override was updated by someone else. Reload and try again.");
    }
  } else {
    try {
      await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).insertOne(doc, { session });
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        throw new DomainError("CONFIGURATION_CONFLICT", `A daily override already exists for ${dateKey}.`);
      }
      throw error;
    }
  }
  await db.collection<DailyRateEventDocument>(COLLECTION_NAMES.dailyRateEvents).insertOne(
    {
      _id: new ObjectId(),
      dailyRateId: doc._id,
      action: existing ? "updated" : "created",
      actorUid,
      before: existing ? serializeDailyRate(existing) : null,
      after: serializeDailyRate(doc),
      createdAt: now,
    },
    { session }
  );
  return doc;
}

export async function saveDailyOverride(db: Db, raw: unknown, actorUid: string) {
  const input = dailyRateWriteSchema.parse(raw);
  const dates = input.dateKey
    ? [input.dateKey]
    : input.startDate && input.endDate
      ? dateKeysInclusive(input.startDate, input.endDate)
      : [];
  if (!dates.length) throw new DomainError("VALIDATION_ERROR", "Provide a single date or a date range.");
  if (dates.length > 1 && !input.confirmBulk) {
    throw new DomainError("VALIDATION_ERROR", "Bulk daily override updates require confirmation.");
  }
  if (input.roomTypeId) await assertRoomsExist(db, [input.roomTypeId]);
  const saved = await withTransaction(db, async (session) => {
    await bumpLock(db, session);
    const docs = [];
    for (const dateKey of dates) {
      docs.push(await upsertDailyRateDoc(db, session, input, dateKey, actorUid));
    }
    return docs;
  });
  return saved.map(serializeDailyRate);
}

export async function removeDailyOverride(db: Db, raw: unknown, actorUid: string) {
  const input = dailyRateRemoveSchema.parse(raw);
  return withTransaction(db, async (session) => {
    await bumpLock(db, session);
    const filter: Record<string, unknown> = {};
    if (input.id) filter._id = toObjectId(input.id);
    else {
      if (input.ratePlanId) filter.ratePlanId = toObjectId(input.ratePlanId, "ratePlanId");
      if (input.roomTypeId) filter.roomTypeId = toObjectId(input.roomTypeId, "roomTypeId");
      if (input.villaConfigurationId) filter.villaConfigurationId = toObjectId(input.villaConfigurationId, "villaConfigurationId");
      if (input.dateKey) filter.dateKey = input.dateKey;
      else if (input.startDate && input.endDate) {
        if (!input.confirmBulk) {
          throw new DomainError("VALIDATION_ERROR", "Bulk daily override removal requires confirmation.");
        }
        filter.dateKey = { $gte: input.startDate, $lte: input.endDate };
      } else {
        throw new DomainError("VALIDATION_ERROR", "Provide an override id, a date, or a confirmed date range.");
      }
    }
    const existing = await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).find(filter, { session }).toArray();
    if (!existing.length) throw new DomainError("NOT_FOUND", "Daily override was not found.");
    await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).deleteMany(filter, { session });
    await db.collection<DailyRateEventDocument>(COLLECTION_NAMES.dailyRateEvents).insertOne(
      {
        _id: new ObjectId(),
        dailyRateId: existing[0]._id,
        action: "removed",
        actorUid,
        before: existing.map(serializeDailyRate),
        after: null,
        createdAt: new Date(),
      },
      { session }
    );
    return { removed: existing.length };
  });
}

export async function getWeekendPricing(db: Db) {
  const doc = await db.collection<WeekendPricingDocument>(COLLECTION_NAMES.weekendPricing).findOne({ _id: "default" });
  if (!doc) {
    return {
      weekend: null,
      defaults: {
        enabled: false,
        weekdays: [5, 6],
        stackingPolicy: "after_season",
        lifecycleStatus: "draft",
      },
    };
  }
  return { weekend: serializeWeekendPricing(doc) };
}

export async function saveWeekendPricing(db: Db, raw: unknown, actorUid: string) {
  const input = weekendPricingWriteSchema.parse(raw);
  const currency = assertCurrency(input.currency || "USD");
  const amountMinor = resolveAmount(input.amountMinor, input.amountMajor, currency);
  const percentBps = input.percentBps ?? (typeof input.percent === "number" ? percentToBps(input.percent) : null);
  assertAdjustment({
    adjustmentType: input.adjustmentType || "percent",
    adjustmentDirection: input.adjustmentDirection ?? null,
    amountMinor,
    percentBps,
  });
  if (!input.weekdays?.length) {
    throw new DomainError("VALIDATION_ERROR", "Select at least one weekday.");
  }
  return withTransaction(db, async (session) => {
    await bumpLock(db, session);
    const existing = await db.collection<WeekendPricingDocument>(COLLECTION_NAMES.weekendPricing).findOne(
      { _id: "default" },
      { session }
    );
    if (existing && input.version != null && input.version !== existing.version) {
      throw new DomainError("STALE_VERSION", "Weekend pricing was updated by someone else. Reload and try again.");
    }
    const now = new Date();
    const doc: WeekendPricingDocument = {
      _id: "default",
      enabled: Boolean(input.enabled),
      weekdays: [...new Set(input.weekdays)].sort(),
      adjustmentType: input.adjustmentType || "percent",
      adjustmentDirection: input.adjustmentDirection ?? null,
      amountMinor,
      percentBps,
      currency,
      stackingPolicy: input.stackingPolicy || "after_season",
      lifecycleStatus: input.lifecycleStatus || existing?.lifecycleStatus || "draft",
      internalNotes: input.internalNotes || "",
      version: existing ? existing.version + 1 : 0,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      updatedBy: actorUid,
    };
    if (existing) {
      const result = await db.collection<WeekendPricingDocument>(COLLECTION_NAMES.weekendPricing).replaceOne(
        { _id: "default", version: existing.version },
        doc,
        { session }
      );
      if (!result.matchedCount) {
        throw new DomainError("STALE_VERSION", "Weekend pricing was updated by someone else. Reload and try again.");
      }
    } else {
      await db.collection<WeekendPricingDocument>(COLLECTION_NAMES.weekendPricing).insertOne(doc, { session });
    }
    await db.collection<WeekendPricingEventDocument>(COLLECTION_NAMES.weekendPricingEvents).insertOne(
      {
        _id: new ObjectId(),
        action: existing ? "updated" : "created",
        actorUid,
        before: existing ? serializeWeekendPricing(existing) : null,
        after: serializeWeekendPricing(doc),
        createdAt: now,
      },
      { session }
    );
    return serializeWeekendPricing(doc);
  });
}

export async function listOccupancyRules(
  db: Db,
  query: { search?: string; lifecycleStatus?: string; roomTypeId?: string }
) {
  const filter: Record<string, unknown> = {};
  if (query.lifecycleStatus && query.lifecycleStatus !== "all") filter.lifecycleStatus = query.lifecycleStatus;
  if (query.roomTypeId) filter.roomTypeId = toObjectId(query.roomTypeId, "roomTypeId");
  if (query.search) filter.name = { $regex: query.search, $options: "i" };
  const docs = await db.collection<OccupancyRuleDocument>(COLLECTION_NAMES.occupancyRules).find(filter).sort({ updatedAt: -1 }).toArray();
  return docs.map(serializeOccupancyRule);
}

export async function getOccupancyRule(db: Db, id: string) {
  const doc = await db.collection<OccupancyRuleDocument>(COLLECTION_NAMES.occupancyRules).findOne({ _id: toObjectId(id) });
  if (!doc) throw new DomainError("NOT_FOUND", "Occupancy rule was not found.");
  const events = await db
    .collection<OccupancyRuleEventDocument>(COLLECTION_NAMES.occupancyRuleEvents)
    .find({ occupancyRuleId: doc._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();
  return {
    rule: serializeOccupancyRule(doc),
    events: events.map((event) => ({
      id: event._id.toString(),
      action: event.action,
      actorUid: event.actorUid,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}

function mergeOccupancy(existing: OccupancyRuleDocument | null, input: OccupancyRuleWriteInput, actorUid: string): OccupancyRuleDocument {
  const currency = assertCurrency(input.currency || existing?.currency || "USD");
  const extraAdultAmountMinor = resolveAmount(
    input.extraAdultAmountMinor ?? existing?.extraAdultAmountMinor,
    input.extraAdultAmountMajor,
    currency
  );
  if (extraAdultAmountMinor == null) throw new DomainError("VALIDATION_ERROR", "Additional adult charge is required.");
  assertSafeMinor(extraAdultAmountMinor, "Additional adult charge");
  if (extraAdultAmountMinor < 0) {
    throw new DomainError("INVALID_ADJUSTMENT", "Occupancy charges cannot be negative. Invalid calculations are not clamped to zero.");
  }
  const extraChildAmountMinor = resolveAmount(
    input.extraChildAmountMinor ?? existing?.extraChildAmountMinor ?? null,
    input.extraChildAmountMajor,
    currency
  );
  const extraInfantAmountMinor = resolveAmount(
    input.extraInfantAmountMinor ?? existing?.extraInfantAmountMinor ?? null,
    input.extraInfantAmountMajor,
    currency
  );
  if (extraChildAmountMinor != null && extraChildAmountMinor < 0) {
    throw new DomainError("INVALID_ADJUSTMENT", "Child charges cannot be negative.");
  }
  if (extraInfantAmountMinor != null && extraInfantAmountMinor < 0) {
    throw new DomainError("INVALID_ADJUSTMENT", "Infant charges cannot be negative.");
  }
  if (extraChildAmountMinor != null && input.childAgeMax == null && existing?.childAgeMax == null) {
    throw new DomainError("VALIDATION_ERROR", "Child age maximum must be configured before child charges can be saved.");
  }
  if (extraInfantAmountMinor != null && input.infantAgeMax == null && existing?.infantAgeMax == null) {
    throw new DomainError("VALIDATION_ERROR", "Infant age maximum must be configured before infant charges can be saved.");
  }
  const roomTypeId = input.roomTypeId ? toObjectId(input.roomTypeId, "roomTypeId") : existing?.roomTypeId ?? null;
  const villaConfigurationId = input.villaConfigurationId
    ? toObjectId(input.villaConfigurationId, "villaConfigurationId")
    : existing?.villaConfigurationId ?? null;
  if (!roomTypeId && !villaConfigurationId) {
    throw new DomainError("VALIDATION_ERROR", "Select a room type or the entire villa.");
  }
  const now = new Date();
  return {
    _id: existing?._id || new ObjectId(),
    name: (input.name || existing?.name || "Occupancy rule").trim(),
    roomTypeId,
    villaConfigurationId,
    ratePlanId: input.ratePlanId ? toObjectId(input.ratePlanId, "ratePlanId") : existing?.ratePlanId ?? null,
    includedGuests: input.includedGuests ?? existing?.includedGuests ?? 2,
    extraAdultAmountMinor,
    extraChildAmountMinor,
    extraInfantAmountMinor,
    childAgeMax: input.childAgeMax ?? existing?.childAgeMax ?? null,
    infantAgeMax: input.infantAgeMax ?? existing?.infantAgeMax ?? null,
    chargeBasis: input.chargeBasis || existing?.chargeBasis || "per_night",
    currency,
    mealOccupancyChargeMinor: resolveAmount(
      input.mealOccupancyChargeMinor ?? existing?.mealOccupancyChargeMinor ?? null,
      input.mealOccupancyChargeMajor,
      currency
    ),
    lifecycleStatus: (input.lifecycleStatus || existing?.lifecycleStatus || "draft") as DynamicPricingLifecycle,
    internalNotes: input.internalNotes ?? existing?.internalNotes ?? "",
    version: existing ? existing.version : 0,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    createdBy: existing?.createdBy || actorUid,
    updatedBy: actorUid,
  };
}

export async function createOccupancyRule(db: Db, raw: unknown, actorUid: string) {
  const input = occupancyRuleWriteSchema.parse(raw);
  const doc = mergeOccupancy(null, input, actorUid);
  if (doc.roomTypeId) await assertRoomsExist(db, [doc.roomTypeId.toString()]);
  try {
    await db.collection<OccupancyRuleDocument>(COLLECTION_NAMES.occupancyRules).insertOne(doc);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new DomainError("CONFIGURATION_CONFLICT", "An occupancy rule already exists for this accommodation and rate plan.");
    }
    throw error;
  }
  await db.collection<OccupancyRuleEventDocument>(COLLECTION_NAMES.occupancyRuleEvents).insertOne({
    _id: new ObjectId(),
    occupancyRuleId: doc._id,
    action: "created",
    actorUid,
    before: null,
    after: serializeOccupancyRule(doc),
    createdAt: new Date(),
  });
  return serializeOccupancyRule(doc);
}

export async function updateOccupancyRule(db: Db, id: string, raw: unknown, actorUid: string) {
  const input = occupancyRuleWriteSchema.parse(raw);
  const existing = await db.collection<OccupancyRuleDocument>(COLLECTION_NAMES.occupancyRules).findOne({ _id: toObjectId(id) });
  if (!existing) throw new DomainError("NOT_FOUND", "Occupancy rule was not found.");
  if (input.version != null && input.version !== existing.version) {
    throw new DomainError("STALE_VERSION", "This occupancy rule was updated by someone else. Reload and try again.");
  }
  const next = mergeOccupancy(existing, input, actorUid);
  next.version = existing.version + 1;
  const result = await db.collection<OccupancyRuleDocument>(COLLECTION_NAMES.occupancyRules).replaceOne(
    { _id: existing._id, version: existing.version },
    next
  );
  if (!result.matchedCount) {
    throw new DomainError("STALE_VERSION", "This occupancy rule was updated by someone else. Reload and try again.");
  }
  await db.collection<OccupancyRuleEventDocument>(COLLECTION_NAMES.occupancyRuleEvents).insertOne({
    _id: new ObjectId(),
    occupancyRuleId: next._id,
    action: "updated",
    actorUid,
    before: serializeOccupancyRule(existing),
    after: serializeOccupancyRule(next),
    createdAt: new Date(),
  });
  return serializeOccupancyRule(next);
}
