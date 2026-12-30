import { MongoServerError, ObjectId, type ClientSession, type Db } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { assertCurrency } from "@/lib/domain/money/money";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import {
  defaultCancellationPolicy,
  defaultMealPlan,
  defaultPaymentPolicy,
  defaultRestrictions,
} from "@/lib/domain/rate-plans/defaults";
import {
  assertNoBlockingIssues,
  childrenOf,
  validatePlanDependencies,
  type RatePlanGraphNode,
} from "@/lib/domain/rate-plans/dependencies";
import { assertCancellationPolicy } from "@/lib/domain/rate-plans/cancellation";
import { parseMajorAmountToMinor, percentToBps } from "@/lib/domain/rate-plans/money";
import { normalizeRatePlanCode, slugCodeFromName } from "@/lib/domain/rate-plans/normalize";
import { assertPaymentPolicy } from "@/lib/domain/rate-plans/payment";
import { evaluateActivationReadiness } from "@/lib/domain/rate-plans/readiness";
import { assertRestrictionConfig, validateRestrictionConfig } from "@/lib/domain/rate-plans/restrictions";
import { serializeAdminRatePlan, serializeRatePlanEvent } from "@/lib/domain/rate-plans/serializers";
import {
  RATE_PLAN_LIMITS,
  type RatePlanDocument,
  type RatePlanEventDocument,
  type RatePlanGraphLockDocument,
  type RatePlanLifecycle,
} from "@/lib/domain/rate-plans/types";
import type { RoomTypeDocument } from "@/lib/domain/rooms/types";
import { resolveLifecycleStatus } from "@/lib/domain/rooms/publication";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { getVillaConfiguration } from "@/lib/services/villa-inventory";
import { ratePlanWriteSchema, type RatePlanWriteInput } from "@/lib/validation/rate-plans";

function toObjectId(id: string, label = "id"): ObjectId {
  if (!ObjectId.isValid(id)) throw new DomainError("VALIDATION_ERROR", `Invalid ${label}.`);
  return new ObjectId(id);
}

function graphNode(plan: RatePlanDocument): RatePlanGraphNode {
  return {
    id: plan._id.toString(),
    publicName: plan.publicName || plan.code || "Untitled plan",
    lifecycleStatus: plan.lifecycleStatus,
    parentRatePlanId: plan.parentRatePlanId ? plan.parentRatePlanId.toString() : null,
    currency: plan.currency,
    applicableRoomTypeIds: plan.applicableRoomTypeIds.map((id) => id.toString()),
    appliesToEntireVilla: plan.appliesToEntireVilla,
    villaConfigurationId: plan.villaConfigurationId ? plan.villaConfigurationId.toString() : null,
    pricingMode: plan.pricingMode,
  };
}

async function withTransaction<T>(db: Db, fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const client = db.client;
  const session = client.startSession();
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
      throw new DomainError("TRANSACTION_UNAVAILABLE", "Rate plan updates require MongoDB transactions.");
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

async function bumpGraphLock(db: Db, session: ClientSession): Promise<void> {
  const now = new Date();
  await db.collection<RatePlanGraphLockDocument>(COLLECTION_NAMES.ratePlanGraphLock).updateOne(
    { _id: "graph" },
    { $inc: { version: 1 }, $set: { updatedAt: now }, $setOnInsert: { _id: "graph" } },
    { upsert: true, session }
  );
}

async function loadAllPlans(db: Db, session?: ClientSession): Promise<RatePlanDocument[]> {
  return db.collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans).find({}, { session }).toArray();
}

async function writeEvent(
  db: Db,
  session: ClientSession,
  event: Omit<RatePlanEventDocument, "_id">
): Promise<void> {
  await db.collection<RatePlanEventDocument>(COLLECTION_NAMES.ratePlanEvents).insertOne(
    { _id: new ObjectId(), ...event },
    { session }
  );
}

function resolveAmountMinor(
  minor: number | null | undefined,
  major: number | null | undefined,
  currency: SupportedCurrency
): number | null {
  if (typeof minor === "number") return minor;
  if (typeof major === "number") return parseMajorAmountToMinor(major, currency);
  return null;
}

async function assertRoomsExist(db: Db, roomTypeIds: string[], session?: ClientSession): Promise<void> {
  if (!roomTypeIds.length) return;
  const ids = roomTypeIds.map((id) => toObjectId(id, "roomTypeId"));
  const count = await db.collection(roomsCollectionName()).countDocuments({ _id: { $in: ids } }, { session });
  if (count !== ids.length) {
    throw new DomainError("MISSING_ROOM_TYPE", "One or more selected room types do not exist.");
  }
}

function mergeWrite(existing: RatePlanDocument | null, input: RatePlanWriteInput, actorUid: string): RatePlanDocument {
  const currency = assertCurrency(input.currency || existing?.currency || "USD");
  const now = new Date();
  const publicName = (input.publicName ?? existing?.publicName ?? "").trim();
  const internalName = (input.internalName?.trim() || existing?.internalName || publicName).trim();
  const rawCode = (input.code || existing?.code || slugCodeFromName(publicName || internalName || "DRAFT")).trim();
  const normalizedCode = rawCode ? normalizeRatePlanCode(rawCode) : `DRAFT_${(existing?._id || new ObjectId()).toString().slice(-8).toUpperCase()}`;

  const independentRates = (input.independentRates || existing?.independentRates.map((rate) => ({
    roomTypeId: rate.roomTypeId.toString(),
    amountMinor: rate.amountMinor,
  })) || []).flatMap((rate) => {
    const amountMinor = resolveAmountMinor(rate.amountMinor, "amountMajor" in rate ? rate.amountMajor : undefined, currency);
    if (amountMinor == null) return [];
    return [{ roomTypeId: toObjectId(rate.roomTypeId, "roomTypeId"), amountMinor }];
  });

  const adjustmentPercentBps =
    input.adjustmentPercentBps ??
    (typeof input.adjustmentPercent === "number" ? percentToBps(input.adjustmentPercent) : existing?.adjustmentPercentBps ?? null);

  const adjustmentAmountMinor = resolveAmountMinor(
    input.adjustmentAmountMinor ?? existing?.adjustmentAmountMinor ?? null,
    input.adjustmentAmountMajor,
    currency
  );

  const villaIndependentNightlyMinor = resolveAmountMinor(
    input.villaIndependentNightlyMinor ?? existing?.villaIndependentNightlyMinor ?? null,
    input.villaIndependentNightlyMajor,
    currency
  );

  return {
    _id: existing?._id || new ObjectId(),
    code: rawCode || normalizedCode,
    normalizedCode,
    publicName,
    internalName,
    publicDescription: input.publicDescription ?? existing?.publicDescription ?? "",
    internalNotes: input.internalNotes ?? existing?.internalNotes ?? "",
    lifecycleStatus: existing?.lifecycleStatus || "draft",
    publicBookingEnabled: false,
    currency,
    pricingMode: input.pricingMode || existing?.pricingMode || "room_base",
    applicableRoomTypeIds: (input.applicableRoomTypeIds ?? existing?.applicableRoomTypeIds.map((id) => id.toString()) ?? []).map(
      (id) => toObjectId(id, "roomTypeId")
    ),
    appliesToEntireVilla: input.appliesToEntireVilla ?? existing?.appliesToEntireVilla ?? false,
    villaConfigurationId: input.villaConfigurationId
      ? toObjectId(input.villaConfigurationId, "villaConfigurationId")
      : input.villaConfigurationId === null
        ? null
        : existing?.villaConfigurationId ?? null,
    parentRatePlanId: input.parentRatePlanId
      ? toObjectId(input.parentRatePlanId, "parentRatePlanId")
      : input.parentRatePlanId === null
        ? null
        : existing?.parentRatePlanId ?? null,
    adjustmentDirection: input.adjustmentDirection ?? existing?.adjustmentDirection ?? null,
    adjustmentPercentBps,
    adjustmentAmountMinor,
    independentRates,
    villaIndependentNightlyMinor,
    mealPlan: input.mealPlan ? { ...defaultMealPlan(), ...input.mealPlan, supplement: { ...defaultMealPlan().supplement, ...input.mealPlan.supplement } } : existing?.mealPlan || defaultMealPlan(),
    cancellationPolicy: input.cancellationPolicy
      ? { ...defaultCancellationPolicy(), ...input.cancellationPolicy, noShow: { ...defaultCancellationPolicy().noShow, ...input.cancellationPolicy.noShow } }
      : existing?.cancellationPolicy || defaultCancellationPolicy(),
    paymentPolicy: input.paymentPolicy ? { ...defaultPaymentPolicy(), ...input.paymentPolicy } : existing?.paymentPolicy || defaultPaymentPolicy(),
    restrictions: input.restrictions ? { ...defaultRestrictions(), ...input.restrictions } : existing?.restrictions || defaultRestrictions(),
    includedServices: input.includedServices ?? existing?.includedServices ?? [],
    displayOrder: input.displayOrder ?? existing?.displayOrder ?? 0,
    version: (existing?.version || 0) + 1,
    needsAttention: false,
    attentionReasons: [],
    createdBy: existing?.createdBy || actorUid,
    updatedBy: actorUid,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    archivedAt: existing?.archivedAt ?? null,
    archivedBy: existing?.archivedBy ?? null,
    schemaVersion: 1,
  };
}

async function refreshAttention(db: Db, plan: RatePlanDocument, session?: ClientSession): Promise<RatePlanDocument> {
  const settings = await getBookingSettings(db, session);
  const reasons = evaluateActivationReadiness(plan, {
    globalMaxStayNights: settings.maxStayNights,
    checkInTime: settings.checkInTime,
  }).map((issue) => issue.message);
  plan.needsAttention = reasons.length > 0 && plan.lifecycleStatus !== "archived";
  plan.attentionReasons = reasons;
  return plan;
}

export async function listRatePlans(
  db: Db,
  query: {
    search?: string;
    roomTypeId?: string;
    entireVilla?: "true" | "false";
    lifecycleStatus?: RatePlanLifecycle | "all";
    currency?: SupportedCurrency;
    pricingMode?: RatePlanDocument["pricingMode"];
    mealPlan?: string;
    cancellationType?: string;
  } = {}
) {
  const filter: Record<string, unknown> = {};
  if (query.lifecycleStatus && query.lifecycleStatus !== "all") filter.lifecycleStatus = query.lifecycleStatus;
  else if (!query.lifecycleStatus) filter.lifecycleStatus = { $ne: "archived" };
  if (query.currency) filter.currency = query.currency;
  if (query.pricingMode) filter.pricingMode = query.pricingMode;
  if (query.roomTypeId) filter.applicableRoomTypeIds = toObjectId(query.roomTypeId, "roomTypeId");
  if (query.entireVilla === "true") filter.appliesToEntireVilla = true;
  if (query.mealPlan) filter["mealPlan.arrangement"] = query.mealPlan;
  if (query.cancellationType) filter["cancellationPolicy.type"] = query.cancellationType;
  if (query.search?.trim()) {
    const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ publicName: rx }, { internalName: rx }, { code: rx }, { normalizedCode: rx }];
  }

  const plans = await db
    .collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans)
    .find(filter)
    .sort({ displayOrder: 1, updatedAt: -1 })
    .toArray();

  const all = await loadAllPlans(db);
  const byId = new Map(all.map((plan) => [plan._id.toString(), plan]));

  return plans.map((plan) => ({
    ...serializeAdminRatePlan(plan),
    parentName: plan.parentRatePlanId ? byId.get(plan.parentRatePlanId.toString())?.publicName ?? null : null,
    childCount: childrenOf(plan._id.toString(), all).length,
  }));
}

export async function getRatePlan(db: Db, id: string): Promise<RatePlanDocument> {
  const plan = await db.collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans).findOne({ _id: toObjectId(id) });
  if (!plan) throw new DomainError("NOT_FOUND", "Rate plan not found.");
  return plan;
}

export async function getRatePlanDetail(db: Db, id: string) {
  const plan = await getRatePlan(db, id);
  const all = await loadAllPlans(db);
  const parent = plan.parentRatePlanId
    ? all.find((item) => item._id.toString() === plan.parentRatePlanId?.toString()) ?? null
    : null;
  const children = all.filter((item) => item.parentRatePlanId?.toString() === plan._id.toString());
  const events = await db
    .collection<RatePlanEventDocument>(COLLECTION_NAMES.ratePlanEvents)
    .find({ ratePlanId: plan._id })
    .sort({ createdAt: -1 })
    .limit(40)
    .toArray();

  return {
    plan: serializeAdminRatePlan(plan),
    parent: parent ? serializeAdminRatePlan(parent) : null,
    children: children.map(serializeAdminRatePlan),
    history: events.map(serializeRatePlanEvent),
  };
}

export async function createRatePlan(db: Db, raw: unknown, actorUid: string) {
  const input = ratePlanWriteSchema.parse(raw ?? {});
  return withTransaction(db, async (session) => {
    await bumpGraphLock(db, session);
    const count = await db.collection(COLLECTION_NAMES.ratePlans).countDocuments({}, { session });
    if (count >= RATE_PLAN_LIMITS.maxPlans) {
      throw new DomainError("VALIDATION_ERROR", `A maximum of ${RATE_PLAN_LIMITS.maxPlans} rate plans is supported.`);
    }
    await assertRoomsExist(db, input.applicableRoomTypeIds || [], session);
    const plan = mergeWrite(null, input, actorUid);
    plan.lifecycleStatus = "draft";
    plan.publicBookingEnabled = false;
    const settings = await getBookingSettings(db, session);
    const restrictionIssues = validateRestrictionConfig(plan.restrictions, settings.maxStayNights);
    if (restrictionIssues.length && plan.lifecycleStatus !== "draft") {
      assertRestrictionConfig(plan.restrictions, settings.maxStayNights);
    }
    const all = await loadAllPlans(db, session);
    if (plan.parentRatePlanId || plan.pricingMode.startsWith("derived")) {
      const issues = validatePlanDependencies(graphNode(plan), all);
      const blocking = issues.filter((issue) => issue.code === "CIRCULAR_DEPENDENCY" || issue.code === "PARENT_ARCHIVED");
      if (blocking.length) assertNoBlockingIssues(blocking);
    }
    await refreshAttention(db, plan, session);
    try {
      await db.collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans).insertOne(plan, { session });
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        throw new DomainError("DUPLICATE_CODE", `Rate plan code ${plan.normalizedCode} is already in use.`);
      }
      throw error;
    }
    const duplicate = await db.collection(COLLECTION_NAMES.ratePlans).findOne(
      { normalizedCode: plan.normalizedCode, _id: { $ne: plan._id } },
      { session }
    );
    if (duplicate) {
      throw new DomainError("DUPLICATE_CODE", `Rate plan code ${plan.normalizedCode} is already in use.`);
    }
    await writeEvent(db, session, {
      ratePlanId: plan._id,
      action: "create",
      actorUid,
      summary: `Created draft rate plan ${plan.publicName || plan.code}`,
      beforeVersion: null,
      afterVersion: plan.version,
      createdAt: new Date(),
    });
    return serializeAdminRatePlan(plan);
  });
}

export async function updateRatePlan(db: Db, id: string, raw: unknown, actorUid: string) {
  const input = ratePlanWriteSchema.parse(raw ?? {});
  return withTransaction(db, async (session) => {
    await bumpGraphLock(db, session);
    const existing = await db
      .collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans)
      .findOne({ _id: toObjectId(id) }, { session });
    if (!existing) throw new DomainError("NOT_FOUND", "Rate plan not found.");
    if (existing.lifecycleStatus === "archived") {
      throw new DomainError("INVALID_TRANSITION", "Archived rate plans must be restored before editing.");
    }
    if (typeof input.version === "number" && input.version !== existing.version) {
      throw new DomainError("STALE_VERSION", "This rate plan was modified by another process.");
    }
    await assertRoomsExist(db, input.applicableRoomTypeIds || existing.applicableRoomTypeIds.map((rid) => rid.toString()), session);
    const next = mergeWrite(existing, input, actorUid);
    next.lifecycleStatus = existing.lifecycleStatus;
    next.publicBookingEnabled = false;
    const settings = await getBookingSettings(db, session);
    if (existing.lifecycleStatus === "active") {
      assertRestrictionConfig(next.restrictions, settings.maxStayNights);
      assertCancellationPolicy(next.cancellationPolicy, next.currency, { checkInTime: settings.checkInTime, requireComplete: true });
      assertPaymentPolicy(next.paymentPolicy, next.currency, settings.paymentMethods);
    }
    const all = (await loadAllPlans(db, session)).map((plan) => (plan._id.equals(next._id) ? next : plan));
    const issues = validatePlanDependencies(graphNode(next), all, {
      requireActiveParent: existing.lifecycleStatus === "active",
    });
    const blocking =
      existing.lifecycleStatus === "draft"
        ? issues.filter((issue) =>
            ["CIRCULAR_DEPENDENCY", "PARENT_ARCHIVED", "NOT_FOUND"].includes(issue.code)
          )
        : issues;
    if (blocking.length) assertNoBlockingIssues(blocking);

    const duplicate = await db.collection(COLLECTION_NAMES.ratePlans).findOne(
      { normalizedCode: next.normalizedCode, _id: { $ne: next._id } },
      { session }
    );
    if (duplicate) {
      throw new DomainError("DUPLICATE_CODE", `Rate plan code ${next.normalizedCode} is already in use.`);
    }

    await refreshAttention(db, next, session);
    const result = await db.collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans).replaceOne(
      { _id: existing._id, version: existing.version },
      next,
      { session }
    );
    if (result.matchedCount !== 1) {
      throw new DomainError("STALE_VERSION", "This rate plan was modified by another process.");
    }
    await writeEvent(db, session, {
      ratePlanId: next._id,
      action: "update",
      actorUid,
      summary: `Updated rate plan ${next.publicName || next.code}`,
      beforeVersion: existing.version,
      afterVersion: next.version,
      createdAt: new Date(),
    });
    return serializeAdminRatePlan(next);
  });
}

async function transitionPlan(
  db: Db,
  id: string,
  actorUid: string,
  action: "activate" | "deactivate" | "archive" | "restore",
  expectedVersion?: number
) {
  return withTransaction(db, async (session) => {
    await bumpGraphLock(db, session);
    const existing = await db
      .collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans)
      .findOne({ _id: toObjectId(id) }, { session });
    if (!existing) throw new DomainError("NOT_FOUND", "Rate plan not found.");
    if (typeof expectedVersion === "number" && expectedVersion !== existing.version) {
      throw new DomainError("STALE_VERSION", "This rate plan was modified by another process.");
    }

    const next: RatePlanDocument = {
      ...existing,
      version: existing.version + 1,
      updatedAt: new Date(),
      updatedBy: actorUid,
      publicBookingEnabled: false,
    };

    const all = await loadAllPlans(db, session);
    const settings = await getBookingSettings(db, session);

    if (action === "activate") {
      if (existing.lifecycleStatus === "archived") {
        throw new DomainError("INVALID_TRANSITION", "Restore the rate plan before activating it.");
      }
      const issues = evaluateActivationReadiness(existing, {
        globalMaxStayNights: settings.maxStayNights,
        checkInTime: settings.checkInTime,
      });
      if (issues.length) {
        throw new DomainError("PUBLISH_INCOMPLETE", issues[0].message, { details: { issues } });
      }
      const depIssues = validatePlanDependencies(graphNode(existing), all, { requireActiveParent: true });
      if (depIssues.length) assertNoBlockingIssues(depIssues);
      next.lifecycleStatus = "active";
    } else if (action === "deactivate") {
      if (existing.lifecycleStatus !== "active") {
        throw new DomainError("INVALID_TRANSITION", "Only active configurations can be deactivated.");
      }
      next.lifecycleStatus = "inactive";
    } else if (action === "archive") {
      const dependents = childrenOf(existing._id.toString(), all);
      if (dependents.length) {
        throw new DomainError(
          "DEPENDENCY_CONFLICT",
          `Cannot archive "${existing.publicName}" because it is the parent of ${dependents.map((item) => item.publicName).join(", ")}.`,
          { details: { dependents } }
        );
      }
      next.lifecycleStatus = "archived";
      next.archivedAt = new Date();
      next.archivedBy = actorUid;
    } else {
      if (existing.lifecycleStatus !== "archived") {
        throw new DomainError("INVALID_TRANSITION", "Only archived rate plans can be restored.");
      }
      next.lifecycleStatus = "draft";
      next.archivedAt = null;
      next.archivedBy = null;
    }

    await refreshAttention(db, next, session);
    const result = await db.collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans).replaceOne(
      { _id: existing._id, version: existing.version },
      next,
      { session }
    );
    if (result.matchedCount !== 1) {
      throw new DomainError("STALE_VERSION", "This rate plan was modified by another process.");
    }
    await writeEvent(db, session, {
      ratePlanId: next._id,
      action,
      actorUid,
      summary: `${action} ${next.publicName || next.code}`,
      beforeVersion: existing.version,
      afterVersion: next.version,
      createdAt: new Date(),
    });
    return serializeAdminRatePlan(next);
  });
}

export async function activateRatePlan(db: Db, id: string, actorUid: string, version?: number) {
  return transitionPlan(db, id, actorUid, "activate", version);
}
export async function deactivateRatePlan(db: Db, id: string, actorUid: string, version?: number) {
  return transitionPlan(db, id, actorUid, "deactivate", version);
}
export async function archiveRatePlan(db: Db, id: string, actorUid: string, version?: number) {
  return transitionPlan(db, id, actorUid, "archive", version);
}
export async function restoreRatePlan(db: Db, id: string, actorUid: string, version?: number) {
  return transitionPlan(db, id, actorUid, "restore", version);
}

export async function duplicateRatePlan(db: Db, id: string, actorUid: string) {
  const existing = await getRatePlan(db, id);
  const suffix = Date.now().toString(36).toUpperCase().slice(-4);
  const copy = {
    ...serializeAdminRatePlan(existing),
    publicName: `${existing.publicName || "Rate plan"} copy`,
    internalName: `${existing.internalName || existing.publicName || "Rate plan"} copy`,
    code: `${existing.normalizedCode}_COPY_${suffix}`.slice(0, RATE_PLAN_LIMITS.maxCodeLength),
    parentRatePlanId: existing.parentRatePlanId ? existing.parentRatePlanId.toString() : null,
    applicableRoomTypeIds: existing.applicableRoomTypeIds.map((rid) => rid.toString()),
    villaConfigurationId: existing.villaConfigurationId ? existing.villaConfigurationId.toString() : null,
    independentRates: existing.independentRates.map((rate) => ({
      roomTypeId: rate.roomTypeId.toString(),
      amountMinor: rate.amountMinor,
    })),
  };
  return createRatePlan(db, copy, actorUid);
}

export async function getRatePlanDependencies(db: Db, id: string) {
  const plan = await getRatePlan(db, id);
  const all = await loadAllPlans(db);
  return {
    plan: serializeAdminRatePlan(plan),
    parent: plan.parentRatePlanId
      ? serializeAdminRatePlan(all.find((item) => item._id.equals(plan.parentRatePlanId!)) || plan)
      : null,
    children: childrenOf(plan._id.toString(), all).map((child) => {
      const full = all.find((item) => item._id.toString() === child.id);
      return full ? serializeAdminRatePlan(full) : child;
    }),
    issues: validatePlanDependencies(graphNode(plan), all),
  };
}

export async function getRatePlanCatalog(db: Db) {
  const rooms = (await db
    .collection(roomsCollectionName())
    .find({})
    .sort({ sortOrder: 1, name: 1 })
    .toArray()) as RoomTypeDocument[];
  const villa = await getVillaConfiguration(db);
  const unitCounts = await db
    .collection(COLLECTION_NAMES.roomUnits)
    .aggregate<{ _id: ObjectId; count: number }>([
      { $match: { operationalStatus: "in_service" } },
      { $group: { _id: "$roomTypeId", count: { $sum: 1 } } },
    ])
    .toArray();
  const countByType = new Map(unitCounts.map((row) => [row._id.toString(), row.count]));

  return {
    rooms: rooms.map((room) => {
      const currency = (room.currency as SupportedCurrency) || "USD";
      const images = room.images || [];
      const cover = room.media?.find((item) => item.isCover)?.url || images[0] || null;
      return {
        id: room._id.toString(),
        name: room.name,
        slug: room.slug,
        thumbnail: cover,
        pricePerNight: room.pricePerNight,
        currency,
        maxGuests: room.maxGuests,
        publicationStatus: resolveLifecycleStatus(room),
        inventoryConfigurationStatus: (countByType.get(room._id.toString()) || 0) > 0 ? "mapped" : "unmapped",
        physicalRoomCount: countByType.get(room._id.toString()) || 0,
      };
    }),
    villa: villa
      ? {
          id: villa._id.toString(),
          name: villa.publicDisplayName || villa.name,
          enabled: villa.enabled,
          mappingApproved: villa.mappingApproved,
          maxGuests: villa.maxGuests ?? null,
          basePriceMinor: villa.basePriceMinor ?? null,
          currency: villa.currency || "USD",
          configurationComplete: Boolean(villa.basePriceMinor && villa.basePriceMinor > 0),
        }
      : null,
    publicBookingEnabled: false,
  };
}

export async function setVillaBasePrice(
  db: Db,
  input: { villaConfigurationId: string; basePriceMinor?: number; basePriceMajor?: number; currency: SupportedCurrency },
  actorUid: string
) {
  const villa = await getVillaConfiguration(db);
  if (!villa || villa._id.toString() !== input.villaConfigurationId) {
    throw new DomainError("INCOMPLETE_VILLA_CONFIGURATION", "Entire villa configuration was not found.");
  }
  const currency = assertCurrency(input.currency);
  const amount =
    typeof input.basePriceMinor === "number"
      ? input.basePriceMinor
      : typeof input.basePriceMajor === "number"
        ? parseMajorAmountToMinor(input.basePriceMajor, currency)
        : null;
  if (amount == null || amount <= 0) {
    throw new DomainError("VALIDATION_ERROR", "Villa base price must be greater than zero.");
  }
  await db.collection(COLLECTION_NAMES.villaConfigurations).updateOne(
    { _id: villa._id },
    { $set: { basePriceMinor: amount, currency, updatedAt: new Date(), updatedBy: actorUid } }
  );
  return getRatePlanCatalog(db);
}

export async function summarizeRatePlans(db: Db) {
  const plans = await db.collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans).find({}).toArray();
  return {
    total: plans.filter((plan) => plan.lifecycleStatus !== "archived").length,
    active: plans.filter((plan) => plan.lifecycleStatus === "active").length,
    drafts: plans.filter((plan) => plan.lifecycleStatus === "draft").length,
    inactive: plans.filter((plan) => plan.lifecycleStatus === "inactive").length,
    needsAttention: plans.filter((plan) => plan.needsAttention && plan.lifecycleStatus !== "archived").length,
  };
}

export { loadAllPlans };
