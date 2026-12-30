import { createHash } from "node:crypto";
import { MongoServerError, ObjectId, type ClientSession, type Db } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { applyBulkOperation, BULK_BASE_POLICY, sourceLabel, weekdayAllowed } from "@/lib/domain/calendar/bulk";
import {
  calendarToday,
  daysForView,
  enumerateCalendarDates,
  monthStart,
  normalizeDateSelection,
} from "@/lib/domain/calendar/dates";
import { resolveRestrictionForDate } from "@/lib/domain/calendar/restrictions";
import {
  CALENDAR_LIMITS,
  type CalendarBatchDocument,
  type CalendarEventDocument,
  type CalendarLockDocument,
  type CalendarRateCell,
  type CalendarView,
} from "@/lib/domain/calendar/types";
import { resolveNightWithExplanation } from "@/lib/domain/dynamic-pricing/resolve";
import type { DailyRateDocument, SeasonalRateDocument, WeekendPricingDocument } from "@/lib/domain/dynamic-pricing/types";
import { DomainError } from "@/lib/domain/errors";
import type { InventoryNightDocument, RoomUnitDocument, VillaConfigurationDocument } from "@/lib/domain/inventory/types";
import { assertCurrency, minorToMajor } from "@/lib/domain/money/money";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import { parseMajorAmountToMinor, percentToBps, RATE_PLAN_ROUNDING_POLICY } from "@/lib/domain/rate-plans/money";
import { planAppliesToTarget, type RoomBaseSource, type VillaBaseSource } from "@/lib/domain/rate-plans/pricing";
import type { AccommodationTarget, RatePlanDocument } from "@/lib/domain/rate-plans/types";
import type { RoomTypeDocument } from "@/lib/domain/rooms/types";
import { getInventoryMode, isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { loadActiveRestrictions } from "@/lib/services/calendar-restrictions";
import { loadActivePricingRules } from "@/lib/services/dynamic-pricing";
import { listActiveLegacyBlocksForDates } from "@/lib/services/room-blocks";
import { getVillaConfiguration } from "@/lib/services/villa-inventory";
import {
  calendarBulkSchema,
  calendarHistoryQuerySchema,
  calendarPreviewSchema,
  calendarQuerySchema,
} from "@/lib/validation/calendar";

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
      throw new DomainError("TRANSACTION_UNAVAILABLE", "Calendar updates require MongoDB transactions.");
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

async function bumpCalendarLock(db: Db, session: ClientSession): Promise<number> {
  const result = await db.collection<CalendarLockDocument>(COLLECTION_NAMES.calendarLock).findOneAndUpdate(
    { _id: "calendar" },
    { $inc: { version: 1 }, $set: { updatedAt: new Date() }, $setOnInsert: { _id: "calendar" } },
    { upsert: true, returnDocument: "after", session }
  );
  return result?.version ?? 1;
}

function hashValue(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

async function loadPlans(db: Db): Promise<RatePlanDocument[]> {
  return db.collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans).find({ lifecycleStatus: { $ne: "archived" } }).toArray();
}

function roomSource(doc: RoomTypeDocument): RoomBaseSource {
  return {
    roomTypeId: doc._id.toString(),
    name: doc.name,
    pricePerNight: Number(doc.pricePerNight || 0),
    basePriceMinor: doc.basePriceMinor ?? null,
    currency: assertCurrency(String(doc.currency || "USD")),
  };
}

function villaSource(config: VillaConfigurationDocument, fallbackCurrency: string): VillaBaseSource {
  return {
    villaConfigurationId: config._id.toString(),
    name: config.publicDisplayName || config.name,
    basePriceMinor: config.basePriceMinor ?? null,
    currency: config.currency || fallbackCurrency,
  };
}

function dailyOverrideFor(
  dailyRates: DailyRateDocument[],
  planId: string,
  dateKey: string,
  target: AccommodationTarget
): DailyRateDocument | null {
  return (
    dailyRates.find((rate) => {
      if (rate.ratePlanId.toString() !== planId || rate.dateKey !== dateKey) return false;
      if (target.kind === "entire_villa") return rate.villaConfigurationId?.toString() === target.villaConfigurationId;
      return rate.roomTypeId?.toString() === target.roomTypeId;
    }) || null
  );
}

function resolveCell(input: {
  plan: RatePlanDocument;
  plansById: Map<string, RatePlanDocument>;
  target: AccommodationTarget;
  room: RoomBaseSource | null;
  villa: VillaBaseSource | null;
  seasons: SeasonalRateDocument[];
  dailyRates: DailyRateDocument[];
  weekend: WeekendPricingDocument | null;
  timeZone: string;
  dateKey: string;
  quoteCurrency: SupportedCurrency;
}): CalendarRateCell {
  if (input.plan.currency !== input.quoteCurrency) {
    throw new DomainError(
      "EXCHANGE_RATE_REQUIRED",
      `Missing exchange rate for ${input.plan.currency} → ${input.quoteCurrency}.`
    );
  }
  const night = resolveNightWithExplanation(
    {
      plan: input.plan,
      plansById: input.plansById,
      target: input.target,
      room: input.room,
      villa: input.villa,
      seasons: input.seasons,
      dailyRates: input.dailyRates,
      weekend: input.weekend,
      timeZone: input.timeZone,
    },
    input.dateKey,
    0
  );
  const override = dailyOverrideFor(input.dailyRates, input.plan._id.toString(), input.dateKey, input.target);
  const derived = input.plan.pricingMode === "derived_percent" || input.plan.pricingMode === "derived_fixed";
  const source = derived && night.source !== "daily_override" && night.source !== "seasonal_rate" ? "derived" : night.source;
  return {
    dateKey: input.dateKey,
    roomTypeId: input.target.kind === "room_type" ? input.target.roomTypeId : null,
    villaConfigurationId: input.target.kind === "entire_villa" ? input.target.villaConfigurationId : null,
    ratePlanId: input.plan._id.toString(),
    ratePlanName: input.plan.publicName,
    currency: input.quoteCurrency,
    baseAmountMinor: night.baseRateMinor,
    parentRateMinor: input.plan.parentRatePlanId ? night.ratePlanNightlyMinor : null,
    seasonalAdjustment: night.season?.adjustmentLabel ?? null,
    weekendAdjustment: night.weekend?.applied ? night.weekend.adjustmentLabel : night.weekend?.skippedReason ?? null,
    dailyOverrideMinor: night.dailyOverride?.amountMinor ?? null,
    dailyOverrideId: override?._id.toString() ?? night.dailyOverride?.id ?? null,
    dailyOverrideVersion: override?.version ?? null,
    effectiveAmountMinor: night.accommodationMinor,
    source,
    sourceLabel: derived && source === "derived" ? "Derived" : sourceLabel(night.source),
    rounding: night.rounding,
    explanation: night.explanation,
  };
}

function resolveWithoutOverride(
  input: Parameters<typeof resolveCell>[0]
): number {
  return resolveCell({
    ...input,
    dailyRates: input.dailyRates.filter((rate) => {
      if (rate.ratePlanId.toString() !== input.plan._id.toString() || rate.dateKey !== input.dateKey) return true;
      if (input.target.kind === "entire_villa") {
        return rate.villaConfigurationId?.toString() !== input.target.villaConfigurationId;
      }
      return rate.roomTypeId?.toString() !== input.target.roomTypeId;
    }),
  }).effectiveAmountMinor;
}

async function sourceFingerprint(db: Db, startDate: string, endDate: string) {
  const [daily, seasons, plans, restrictions, weekend] = await Promise.all([
    db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).find({ dateKey: { $gte: startDate, $lte: endDate } }).toArray(),
    db.collection<SeasonalRateDocument>(COLLECTION_NAMES.seasonalRates).find({}).project({ _id: 1, version: 1, updatedAt: 1 }).toArray(),
    db.collection<RatePlanDocument>(COLLECTION_NAMES.ratePlans).find({}).project({ _id: 1, version: 1, updatedAt: 1 }).toArray(),
    db.collection(COLLECTION_NAMES.restrictions).find({}).project({ _id: 1, version: 1, updatedAt: 1 }).toArray(),
    db.collection<WeekendPricingDocument>(COLLECTION_NAMES.weekendPricing).findOne({ _id: "default" }),
  ]);
  return hashValue({
    daily: daily.map((row) => [row._id.toString(), row.version, row.amountMinor, row.dateKey]),
    seasons: seasons.map((row) => [String(row._id), row.version]),
    plans: plans.map((row) => [String(row._id), row.version]),
    restrictions: restrictions.map((row) => [String(row._id), row.version]),
    weekend: weekend?.version ?? 0,
  });
}

function inventoryForDate(input: {
  dateKey: string;
  roomTypeId: string;
  units: RoomUnitDocument[];
  nights: InventoryNightDocument[];
  legacyBlocks: Array<{ roomId?: string; dateKey?: string; active?: boolean }>;
  roomAvailable: boolean;
}) {
  const units = input.units.filter((unit) => unit.roomTypeId.toString() === input.roomTypeId);
  const inService = units.filter((unit) => unit.operationalStatus === "in_service");
  const outOfService = units.filter((unit) => unit.operationalStatus === "out_of_service");
  const dateNights = input.nights.filter(
    (night) => night.dateKey === input.dateKey && night.roomTypeId.toString() === input.roomTypeId && night.active !== false
  );
  const occupied = new Set(dateNights.map((night) => night.unitId.toString()));
  const remainingSimulated = inService.filter((unit) => !occupied.has(unit._id.toString())).length;
  const blocked = input.legacyBlocks.some(
    (block) => block.dateKey === input.dateKey && block.roomId === input.roomTypeId && block.active !== false
  );
  const mapped = units.length > 0;
  return {
    dateKey: input.dateKey,
    configuredCapacity: units.length,
    inServiceUnits: inService.length,
    outOfServiceUnits: outOfService.length,
    bookingAllocations: dateNights.filter((night) => night.allocationType === "reservation").length,
    pendingHolds: dateNights.filter((night) => night.allocationType === "pending_hold").length,
    maintenanceBlocks: dateNights.filter((night) => night.allocationType === "maintenance").length,
    ownerBlocks: dateNights.filter((night) => night.allocationType === "owner_block").length,
    v2SimulatedAvailable: mapped ? remainingSimulated : null,
    legacyLiveAvailable: input.roomAvailable ? (blocked ? 0 : 1) : 0,
    unmapped: !mapped,
    unverified: !mapped,
    authority: "legacy_room_blocks",
  };
}

function villaInventoryForDate(input: {
  dateKey: string;
  villa: VillaConfigurationDocument | null;
  units: RoomUnitDocument[];
  nights: InventoryNightDocument[];
}) {
  if (!input.villa) {
    return {
      dateKey: input.dateKey,
      status: "unverified" as const,
      reason: "Entire villa configuration is missing.",
      includedUnits: 0,
      remainingSimulated: null,
      sharedInventory: true,
    };
  }
  if (!input.villa.mappingApproved || !input.villa.includedUnitIds.length) {
    return {
      dateKey: input.dateKey,
      status: "unverified" as const,
      reason: "Entire villa mapping is incomplete. Shared inventory cannot be verified.",
      includedUnits: input.villa.includedUnitIds.length,
      remainingSimulated: null,
      sharedInventory: true,
    };
  }
  const included = new Set(input.villa.includedUnitIds.map((id) => id.toString()));
  const blocked = input.nights.filter(
    (night) => night.dateKey === input.dateKey && night.active !== false && included.has(night.unitId.toString())
  );
  const remaining = [...included].filter((id) => !blocked.some((night) => night.unitId.toString() === id)).length;
  const available = remaining === included.size;
  return {
    dateKey: input.dateKey,
    status: available ? ("simulated_available" as const) : ("simulated_unavailable" as const),
    reason: available
      ? "Simulated villa availability uses included physical unit-nights. This is not live public inventory."
      : "An included unit-night is allocated or blocked, so simulated villa availability is closed.",
    includedUnits: included.size,
    remainingSimulated: available ? 1 : 0,
    sharedInventory: true,
    bookingAllocations: blocked.filter((night) => night.allocationType === "reservation").length,
    pendingHolds: blocked.filter((night) => night.allocationType === "pending_hold").length,
    maintenanceBlocks: blocked.filter((night) => night.allocationType === "maintenance").length,
    ownerBlocks: blocked.filter((night) => night.allocationType === "owner_block").length,
  };
}

export async function loadCalendar(db: Db, rawQuery: unknown) {
  const query = calendarQuerySchema.parse(rawQuery);
  const settings = await getBookingSettings(db);
  const timeZone = settings.propertyTimezone || "Asia/Colombo";
  const today = calendarToday(timeZone);
  const view = (query.view || "14") as CalendarView;
  const startDate = view === "month" ? monthStart(query.startDate || today) : query.startDate || today;
  const days = daysForView(view, startDate);
  const dates = enumerateCalendarDates(startDate, days);
  const endDate = dates[dates.length - 1];
  const quoteCurrency = assertCurrency(query.currency || "USD");

  const [rooms, plans, rules, restrictions, units, nights, villa, legacyBlocks] = await Promise.all([
    db.collection(roomsCollectionName()).find({}).sort({ sortOrder: 1, name: 1 }).toArray() as Promise<RoomTypeDocument[]>,
    loadPlans(db),
    loadActivePricingRules(db),
    loadActiveRestrictions(db, startDate, endDate),
    db.collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits).find({ operationalStatus: { $ne: "archived" } }).toArray(),
    db
      .collection<InventoryNightDocument>(COLLECTION_NAMES.inventoryNights)
      .find({ dateKey: { $gte: startDate, $lte: endDate }, active: { $ne: false } })
      .toArray(),
    getVillaConfiguration(db),
    listActiveLegacyBlocksForDates(db, dates),
  ]);

  const plansById = new Map(plans.map((plan) => [plan._id.toString(), plan]));
  const filteredRooms = query.roomTypeId ? rooms.filter((room) => room._id.toString() === query.roomTypeId) : rooms;
  const includeVilla = query.villa !== "false";
  const filteredPlans = query.ratePlanId ? plans.filter((plan) => plan._id.toString() === query.ratePlanId) : plans;

  const groups = [];
  for (const room of filteredRooms) {
    const target: AccommodationTarget = { kind: "room_type", roomTypeId: room._id.toString() };
    const applicable = filteredPlans.filter((plan) => planAppliesToTarget(plan, target));
    const inventory = dates.map((dateKey) =>
      inventoryForDate({
        dateKey,
        roomTypeId: room._id.toString(),
        units,
        nights,
        legacyBlocks: legacyBlocks as Array<{ roomId?: string; dateKey?: string; active?: boolean }>,
        roomAvailable: room.isAvailable !== false,
      })
    );
    const rates = applicable.map((plan) => ({
      ratePlanId: plan._id.toString(),
      ratePlanName: plan.publicName,
      pricingMode: plan.pricingMode,
      cells: dates.map((dateKey) => {
        try {
          return resolveCell({
            plan,
            plansById,
            target,
            room: roomSource(room),
            villa: null,
            seasons: rules.seasons,
            dailyRates: rules.dailyRates,
            weekend: rules.weekend,
            timeZone,
            dateKey,
            quoteCurrency,
          });
        } catch (error) {
          return {
            dateKey,
            roomTypeId: room._id.toString(),
            villaConfigurationId: null,
            ratePlanId: plan._id.toString(),
            ratePlanName: plan.publicName,
            currency: quoteCurrency,
            error: error instanceof DomainError ? error.message : "Unable to calculate this rate.",
          };
        }
      }),
    }));
    const restrictionRows = dates.map((dateKey) =>
      resolveRestrictionForDate(
        restrictions,
        dateKey,
        { roomTypeId: room._id.toString(), ratePlanId: query.ratePlanId || null },
        "calendar"
      )
    );
    groups.push({
      kind: "room_type" as const,
      id: room._id.toString(),
      name: room.name,
      inventory,
      rates,
      restrictions: restrictionRows,
    });
  }

  if (includeVilla && villa) {
    const target: AccommodationTarget = { kind: "entire_villa", villaConfigurationId: villa._id.toString() };
    const applicable = filteredPlans.filter((plan) => planAppliesToTarget(plan, target));
    groups.push({
      kind: "entire_villa" as const,
      id: villa._id.toString(),
      name: villa.publicDisplayName || villa.name || "Entire Villa",
      inventory: dates.map((dateKey) => villaInventoryForDate({ dateKey, villa, units, nights })),
      rates: applicable.map((plan) => ({
        ratePlanId: plan._id.toString(),
        ratePlanName: plan.publicName,
        pricingMode: plan.pricingMode,
        cells: dates.map((dateKey) => {
          try {
            return resolveCell({
              plan,
              plansById,
              target,
              room: null,
              villa: villaSource(villa, settings.baseCurrency),
              seasons: rules.seasons,
              dailyRates: rules.dailyRates,
              weekend: rules.weekend,
              timeZone,
              dateKey,
              quoteCurrency,
            });
          } catch (error) {
            return {
              dateKey,
              roomTypeId: null,
              villaConfigurationId: villa._id.toString(),
              ratePlanId: plan._id.toString(),
              ratePlanName: plan.publicName,
              currency: quoteCurrency,
              error: error instanceof DomainError ? error.message : "Unable to calculate this rate.",
            };
          }
        }),
      })),
      restrictions: dates.map((dateKey) =>
        resolveRestrictionForDate(
          restrictions,
          dateKey,
          {
            villaConfigurationId: villa._id.toString(),
            ratePlanId: query.ratePlanId || null,
          },
          "calendar"
        )
      ),
      mappingApproved: villa.mappingApproved,
      includedUnitIds: villa.includedUnitIds.map((id) => id.toString()),
    });
  }

  const fingerprint = await sourceFingerprint(db, startDate, endDate);
  return {
    timezone: timeZone,
    today,
    startDate,
    endDate,
    view,
    dates,
    currency: quoteCurrency,
    fingerprint,
    inventoryMode: getInventoryMode(),
    inventoryV2Enabled: isInventoryV2Enabled(),
    publicRatePlansActivated: false,
    notice: isInventoryV2Enabled()
      ? "Inventory V2 is enabled in this environment. Live availability uses inventory nights. Legacy room blocks are migration evidence only and are not combined as independent sales."
      : "Inventory V2 is disabled. Legacy live availability uses roomBlocks. Configured physical units and inventoryNights are shown only as configuration analysis or V2 simulation. These authorities are never combined as independent sales.",
    taxes: {
      taxPercent: settings.taxPercent,
      serviceChargePercent: settings.serviceChargePercent,
      taxState: settings.taxPercent == null ? "unconfigured" : settings.taxPercent === 0 ? "configured_zero" : "configured",
      serviceState:
        settings.serviceChargePercent == null
          ? "unconfigured"
          : settings.serviceChargePercent === 0
            ? "configured_zero"
            : "configured",
    },
    rounding: RATE_PLAN_ROUNDING_POLICY,
    groups,
    rooms: rooms.map((room) => ({ id: room._id.toString(), name: room.name })),
    ratePlans: plans.map((plan) => ({ id: plan._id.toString(), name: plan.publicName, pricingMode: plan.pricingMode })),
    villa: villa
      ? {
          id: villa._id.toString(),
          name: villa.publicDisplayName || villa.name,
          mappingApproved: villa.mappingApproved,
          includedUnitIds: villa.includedUnitIds.map((id) => id.toString()),
        }
      : null,
  };
}

export async function previewCalendarCell(db: Db, raw: unknown) {
  const input = calendarPreviewSchema.parse(raw);
  const calendar = await loadCalendar(db, {
    startDate: input.dateKey,
    view: "7",
    roomTypeId: input.roomTypeId || undefined,
    ratePlanId: input.ratePlanId,
    villa: input.villaConfigurationId ? "true" : "false",
    currency: input.currency,
  });
  const group = calendar.groups.find((item) =>
    input.villaConfigurationId ? item.kind === "entire_villa" : item.id === input.roomTypeId
  );
  const rate = group?.rates.find((row) => row.ratePlanId === input.ratePlanId);
  const cell = rate?.cells.find((item) => item.dateKey === input.dateKey);
  if (!cell || "error" in cell) {
    throw new DomainError("VALIDATION_ERROR", "error" in (cell || {}) ? String((cell as { error: string }).error) : "Rate cell was not found.");
  }
  const amountMinor =
    input.amountMinor ?? (input.amountMajor != null ? parseMajorAmountToMinor(input.amountMajor, input.currency) : null);
  return {
    current: cell,
    proposedAmountMinor: amountMinor,
    proposedAmountMajor: amountMinor != null ? minorToMajor(amountMinor) : null,
    removeExplanation:
      "Removing this daily override restores the Phase 07B resolved rate from seasonal, weekend, rate-plan and base-rate rules. The room base rate is not changed.",
    fingerprint: calendar.fingerprint,
  };
}

export async function saveCalendarOverride(db: Db, raw: unknown, actorUid: string) {
  const input = calendarPreviewSchema.parse(raw);
  const amountMinor =
    input.amountMinor ?? (input.amountMajor != null ? parseMajorAmountToMinor(input.amountMajor, input.currency) : null);
  if (amountMinor == null) throw new DomainError("VALIDATION_ERROR", "Override amount is required.");
  const existing = await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).findOne({
    ratePlanId: toObjectId(input.ratePlanId, "ratePlanId"),
    dateKey: input.dateKey,
    roomTypeId: input.roomTypeId ? toObjectId(input.roomTypeId, "roomTypeId") : null,
    villaConfigurationId: input.villaConfigurationId ? toObjectId(input.villaConfigurationId, "villaConfigurationId") : null,
  });
  if (existing && input.version == null) {
    throw new DomainError("STALE_VERSION", "This daily override requires the current version. Reload and try again.");
  }
  if (existing && input.version !== existing.version) {
    throw new DomainError("STALE_VERSION", "This daily override was updated by someone else. Reload and try again.");
  }
  const { saveDailyOverride } = await import("@/lib/services/dynamic-pricing");
  const saved = await saveDailyOverride(
    db,
    {
      roomTypeId: input.roomTypeId ?? null,
      villaConfigurationId: input.villaConfigurationId ?? null,
      ratePlanId: input.ratePlanId,
      dateKey: input.dateKey,
      amountMinor,
      currency: input.currency,
      internalNotes: input.reason || "",
      version: input.version,
    },
    actorUid
  );
  await db.collection<CalendarEventDocument>(COLLECTION_NAMES.calendarEvents).insertOne({
    _id: new ObjectId(),
    action: "daily_override_saved",
    actorUid,
    dateKey: input.dateKey,
    roomTypeId: input.roomTypeId ?? null,
    ratePlanId: input.ratePlanId,
    before: null,
    after: saved[0] ?? saved,
    createdAt: new Date(),
  });
  return { override: saved[0] ?? saved, publicRatePlansActivated: false };
}

export async function removeCalendarOverride(db: Db, raw: unknown, actorUid: string) {
  const input = calendarPreviewSchema.parse(raw);
  const existing = await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).findOne({
    ratePlanId: toObjectId(input.ratePlanId, "ratePlanId"),
    dateKey: input.dateKey,
    roomTypeId: input.roomTypeId ? toObjectId(input.roomTypeId, "roomTypeId") : null,
    villaConfigurationId: input.villaConfigurationId ? toObjectId(input.villaConfigurationId, "villaConfigurationId") : null,
  });
  if (existing && input.version != null && input.version !== existing.version) {
    throw new DomainError("STALE_VERSION", "This daily override was updated by someone else. Reload and try again.");
  }
  const { removeDailyOverride } = await import("@/lib/services/dynamic-pricing");
  const result = await removeDailyOverride(
    db,
    {
      roomTypeId: input.roomTypeId ?? null,
      villaConfigurationId: input.villaConfigurationId ?? null,
      ratePlanId: input.ratePlanId,
      dateKey: input.dateKey,
    },
    actorUid
  );
  await db.collection<CalendarEventDocument>(COLLECTION_NAMES.calendarEvents).insertOne({
    _id: new ObjectId(),
    action: "daily_override_removed",
    actorUid,
    dateKey: input.dateKey,
    roomTypeId: input.roomTypeId ?? null,
    ratePlanId: input.ratePlanId,
    before: result,
    after: null,
    createdAt: new Date(),
  });
  return {
    ...result,
    explanation:
      "The daily override was removed. The effective price now falls back to seasonal, weekend, rate-plan and base-rate resolution. The room base rate was not changed.",
  };
}

function bulkAmount(input: { amountMinor?: number; amountMajor?: number; currency: SupportedCurrency }) {
  if (input.amountMinor != null) return input.amountMinor;
  if (input.amountMajor != null) return parseMajorAmountToMinor(input.amountMajor, input.currency);
  return null;
}

export async function previewBulkUpdate(db: Db, raw: unknown) {
  const input = calendarBulkSchema.parse(raw);
  const dates = normalizeDateSelection(input.dates);
  if (dates.length > CALENDAR_LIMITS.maxDays) {
    throw new DomainError("VALIDATION_ERROR", "Bulk updates are limited to 31 dates.");
  }
  const settings = await getBookingSettings(db);
  const timeZone = settings.propertyTimezone || "Asia/Colombo";
  const quoteCurrency = assertCurrency(input.currency);
  const [rooms, plans, rules, villa] = await Promise.all([
    db.collection(roomsCollectionName()).find({}).toArray() as Promise<RoomTypeDocument[]>,
    loadPlans(db),
    loadActivePricingRules(db),
    getVillaConfiguration(db),
  ]);
  const plansById = new Map(plans.map((plan) => [plan._id.toString(), plan]));
  const percentBps = input.percentBps ?? (typeof input.percent === "number" ? percentToBps(input.percent) : null);
  const amountMinor = bulkAmount({ amountMinor: input.amountMinor, amountMajor: input.amountMajor, currency: quoteCurrency });
  const cells = [];
  const skipped = [];

  const targets: Array<{ room: RoomTypeDocument | null; villa: VillaConfigurationDocument | null; target: AccommodationTarget }> = [];
  for (const roomId of input.roomTypeIds) {
    const room = rooms.find((item) => item._id.toString() === roomId);
    if (!room) {
      skipped.push({ roomTypeId: roomId, reason: "Room type was not found." });
      continue;
    }
    targets.push({ room, villa: null, target: { kind: "room_type", roomTypeId: roomId } });
  }
  if (input.villaConfigurationId) {
    if (!villa || villa._id.toString() !== input.villaConfigurationId) {
      skipped.push({ villaConfigurationId: input.villaConfigurationId, reason: "Villa configuration was not found." });
    } else {
      targets.push({ room: null, villa, target: { kind: "entire_villa", villaConfigurationId: input.villaConfigurationId } });
    }
  }
  if (!targets.length) throw new DomainError("VALIDATION_ERROR", "Select at least one room type or the entire villa.");

  for (const target of targets) {
    for (const planId of input.ratePlanIds) {
      const plan = plansById.get(planId);
      if (!plan) {
        skipped.push({ ratePlanId: planId, reason: "Rate plan was not found." });
        continue;
      }
      if (!planAppliesToTarget(plan, target.target)) {
        skipped.push({ ratePlanId: planId, reason: "Rate plan does not apply to this accommodation." });
        continue;
      }
      for (const dateKey of dates) {
        if (!weekdayAllowed(dateKey, input.weekdays, timeZone)) {
          skipped.push({ dateKey, ratePlanId: planId, reason: "Date is outside the selected weekdays." });
          continue;
        }
        try {
          const current = resolveCell({
            plan,
            plansById,
            target: target.target,
            room: target.room ? roomSource(target.room) : null,
            villa: target.villa ? villaSource(target.villa, settings.baseCurrency) : null,
            seasons: rules.seasons,
            dailyRates: rules.dailyRates,
            weekend: rules.weekend,
            timeZone,
            dateKey,
            quoteCurrency,
          });
          const fallback = resolveWithoutOverride({
            plan,
            plansById,
            target: target.target,
            room: target.room ? roomSource(target.room) : null,
            villa: target.villa ? villaSource(target.villa, settings.baseCurrency) : null,
            seasons: rules.seasons,
            dailyRates: rules.dailyRates,
            weekend: rules.weekend,
            timeZone,
            dateKey,
            quoteCurrency,
          });
          const proposed = applyBulkOperation({
            operation: input.operation,
            currentEffectiveMinor: current.effectiveAmountMinor,
            amountMinor,
            percentBps,
            currency: quoteCurrency,
            fallbackWithoutOverrideMinor: fallback,
          });
          cells.push({
            dateKey,
            roomTypeId: current.roomTypeId,
            villaConfigurationId: current.villaConfigurationId,
            ratePlanId: planId,
            ratePlanName: plan.publicName,
            currentEffectiveMinor: current.effectiveAmountMinor,
            proposedMinor: proposed,
            differenceMinor: proposed - current.effectiveAmountMinor,
            currency: quoteCurrency,
            existingOverride: current.dailyOverrideMinor != null,
            dailyOverrideVersion: current.dailyOverrideVersion,
            source: current.sourceLabel,
          });
        } catch (error) {
          skipped.push({
            dateKey,
            ratePlanId: planId,
            reason: error instanceof DomainError ? error.message : "Unable to calculate this cell.",
          });
        }
      }
    }
  }

  if (cells.length > CALENDAR_LIMITS.maxBulkCells) {
    throw new DomainError("VALIDATION_ERROR", `Bulk updates are limited to ${CALENDAR_LIMITS.maxBulkCells} cells.`);
  }

  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  const fingerprint = await sourceFingerprint(db, startDate, endDate);
  return {
    previewOnly: true,
    basePolicy: BULK_BASE_POLICY,
    operation: input.operation,
    dates,
    roomTypeIds: input.roomTypeIds,
    ratePlanIds: input.ratePlanIds,
    affectedNights: dates.length,
    affectedRecords: cells.length,
    cells,
    skipped,
    conflicts: [],
    fingerprint,
    rounding: RATE_PLAN_ROUNDING_POLICY,
  };
}

export async function applyBulkUpdate(db: Db, raw: unknown, actorUid: string) {
  const input = calendarBulkSchema.parse(raw);
  if (!input.confirm) throw new DomainError("VALIDATION_ERROR", "Bulk updates require explicit confirmation.");
  if (!input.idempotencyKey) throw new DomainError("VALIDATION_ERROR", "Idempotency key is required.");
  if (!input.previewFingerprint) throw new DomainError("VALIDATION_ERROR", "Preview fingerprint is required.");

  const requestHash = hashValue({ ...input, confirm: true });
  const existing = await db.collection<CalendarBatchDocument>(COLLECTION_NAMES.calendarBatches).findOne({
    idempotencyKey: input.idempotencyKey,
  });
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new DomainError("IDEMPOTENCY_CONFLICT", "This idempotency key was already used with a different request.");
    }
    return existing.result;
  }

  const preview = await previewBulkUpdate(db, input);
  if (preview.fingerprint !== input.previewFingerprint) {
    throw new DomainError("STALE_VERSION", "Source rates changed after preview. Refresh and preview again.");
  }

  const result = await withTransaction(db, async (session) => {
    await bumpCalendarLock(db, session);
    const latest = await sourceFingerprint(db, preview.dates[0], preview.dates[preview.dates.length - 1]);
    if (latest !== input.previewFingerprint) {
      throw new DomainError("STALE_VERSION", "Source rates changed after preview. Refresh and preview again.");
    }
    const applied = [];
    for (const cell of preview.cells) {
      if (input.operation === "remove_overrides") {
        const filter = {
          ratePlanId: toObjectId(cell.ratePlanId, "ratePlanId"),
          dateKey: cell.dateKey,
          roomTypeId: cell.roomTypeId ? toObjectId(cell.roomTypeId, "roomTypeId") : null,
          villaConfigurationId: cell.villaConfigurationId ? toObjectId(cell.villaConfigurationId, "villaConfigurationId") : null,
        };
        const current = await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).findOne(filter, { session });
        if (current) {
          await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).deleteOne({ _id: current._id, version: current.version }, { session });
        }
        applied.push({ ...cell, before: current?.amountMinor ?? null, after: cell.proposedMinor });
        continue;
      }
      const filter = {
        ratePlanId: toObjectId(cell.ratePlanId, "ratePlanId"),
        dateKey: cell.dateKey,
        roomTypeId: cell.roomTypeId ? toObjectId(cell.roomTypeId, "roomTypeId") : null,
        villaConfigurationId: cell.villaConfigurationId ? toObjectId(cell.villaConfigurationId, "villaConfigurationId") : null,
      };
      const current = await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).findOne(filter, { session });
      if (current && cell.dailyOverrideVersion != null && current.version !== cell.dailyOverrideVersion) {
        throw new DomainError("STALE_VERSION", "A daily override changed during bulk apply. Refresh and preview again.");
      }
      const now = new Date();
      const doc: DailyRateDocument = {
        _id: current?._id || new ObjectId(),
        roomTypeId: filter.roomTypeId,
        villaConfigurationId: filter.villaConfigurationId,
        ratePlanId: filter.ratePlanId,
        dateKey: cell.dateKey,
        amountMinor: cell.proposedMinor,
        currency: cell.currency,
        internalNotes: `Bulk ${input.operation}`,
        version: current ? current.version + 1 : 0,
        createdAt: current?.createdAt || now,
        updatedAt: now,
        createdBy: current?.createdBy || actorUid,
        updatedBy: actorUid,
      };
      if (current) {
        const replaced = await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).replaceOne(
          { _id: current._id, version: current.version },
          doc,
          { session }
        );
        if (!replaced.matchedCount) {
          throw new DomainError("STALE_VERSION", "A daily override changed during bulk apply. Refresh and preview again.");
        }
      } else {
        try {
          await db.collection<DailyRateDocument>(COLLECTION_NAMES.dailyRates).insertOne(doc, { session });
        } catch (error) {
          if (error instanceof MongoServerError && error.code === 11000) {
            throw new DomainError("CONFIGURATION_CONFLICT", `A daily override already exists for ${cell.dateKey}.`);
          }
          throw error;
        }
      }
      applied.push({ ...cell, before: current?.amountMinor ?? cell.currentEffectiveMinor, after: cell.proposedMinor });
    }

    const payload = {
      applied: applied.length,
      cells: applied,
      skipped: preview.skipped,
      idempotencyKey: input.idempotencyKey,
      publicRatePlansActivated: false,
    };
    try {
      await db.collection<CalendarBatchDocument>(COLLECTION_NAMES.calendarBatches).insertOne(
        {
          _id: new ObjectId(),
          idempotencyKey: input.idempotencyKey!,
          requestHash,
          previewFingerprint: input.previewFingerprint!,
          status: "applied",
          actorUid,
          preview,
          result: payload,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        { session }
      );
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        throw new DomainError("IDEMPOTENCY_CONFLICT", "This bulk update was already applied.");
      }
      throw error;
    }
    await db.collection<CalendarEventDocument>(COLLECTION_NAMES.calendarEvents).insertOne(
      {
        _id: new ObjectId(),
        action: "bulk_apply",
        actorUid,
        dateKey: preview.dates[0] ?? null,
        roomTypeId: input.roomTypeIds[0] ?? null,
        ratePlanId: input.ratePlanIds[0] ?? null,
        before: preview.cells.map((cell) => ({ dateKey: cell.dateKey, amount: cell.currentEffectiveMinor })),
        after: applied,
        createdAt: new Date(),
      },
      { session }
    );
    return payload;
  });

  return result;
}

export async function listCalendarHistory(db: Db, rawQuery: unknown) {
  const query = calendarHistoryQuerySchema.parse(rawQuery);
  const events = await db
    .collection<CalendarEventDocument>(COLLECTION_NAMES.calendarEvents)
    .find({})
    .sort({ createdAt: -1 })
    .limit(query.limit)
    .toArray();
  return events.map((event) => ({
    id: event._id.toString(),
    action: event.action,
    actorUid: event.actorUid,
    dateKey: event.dateKey,
    roomTypeId: event.roomTypeId,
    ratePlanId: event.ratePlanId,
    before: event.before,
    after: event.after,
    createdAt: event.createdAt.toISOString(),
  }));
}
