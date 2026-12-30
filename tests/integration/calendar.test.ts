import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { evaluateStayAgainstCalendarRestrictions } from "@/lib/domain/calendar/restrictions";
import { DomainError } from "@/lib/domain/errors";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { applyBulkUpdate, loadCalendar, previewBulkUpdate, saveCalendarOverride } from "@/lib/services/calendar";
import { createRestriction, loadActiveRestrictions } from "@/lib/services/calendar-restrictions";
import { createSeasonalRate, saveDailyOverride } from "@/lib/services/dynamic-pricing";
import { allocateEntireVilla, allocateMultipleRooms, createUnitBlocks } from "@/lib/services/inventory-allocation";
import { countInventoryWrites, previewPricing } from "@/lib/services/pricing-preview";
import { activateRatePlan, createRatePlan } from "@/lib/services/rate-plans";
import { createRoomUnit } from "@/lib/services/room-units";
import { upsertVillaConfiguration } from "@/lib/services/villa-inventory";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

const actor = "calendar-tester";

function completePolicies() {
  return {
    mealPlan: {
      arrangement: "room_only",
      displayName: "Room only",
      includedMeals: [],
      guestDescription: "",
      internalNotes: "",
      includedInNightlyRate: true,
      supplement: { enabled: false, amountMinor: null, currency: null, chargeBasis: null },
    },
    cancellationPolicy: {
      type: "non_refundable",
      windows: [],
      noShow: { penaltyType: "full_stay", percentBps: null, amountMinor: null, currency: null },
      cutoffTime: null,
      guestSummary: "Non-refundable configuration for isolated testing.",
    },
    paymentPolicy: {
      eligibleMethods: ["pay_at_property", "bank_transfer"],
      prepayment: "none",
      depositPercentBps: null,
      depositAmountMinor: null,
      depositCurrency: null,
      depositDueDaysBeforeArrival: null,
      instructionsSummary: "",
    },
  };
}

describe("rates and availability calendar", () => {
  let mongo: TestMongo;
  let roomId: string;
  let planId: string;
  let derivedId: string;
  let unitA: string;
  let unitB: string;
  let villaId: string;

  beforeAll(async () => {
    mongo = await createTestMongo("calendar");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" } as never,
      { $set: { taxPercent: 0, serviceChargePercent: 0, propertyTimezone: "Asia/Colombo", entireVillaEnabled: true, physicalMappingApproved: true } }
    );
    const roomInsert = await mongo.db.collection(roomsCollectionName()).insertOne({
      name: "Deluxe River View Double Room",
      slug: "deluxe-river-view-double-room",
      description: "Synthetic isolated test room",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 6,
      bedrooms: 1,
      bathrooms: 1,
      amenities: [],
      images: [],
      isAvailable: true,
      status: "active",
      createdAt: new Date(),
    });
    roomId = roomInsert.insertedId.toString();
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertOne({
      guestName: "Historical Guest",
      totalPrice: 300,
      pricePerNight: 100,
      nights: 3,
      status: "confirmed",
      createdAt: new Date("2025-01-01"),
    });
    await mongo.db.collection(COLLECTION_NAMES.roomBlocks).insertOne({
      roomId,
      dateKey: "2026-08-12",
      active: true,
    });
    const a = await createRoomUnit(mongo.db, { roomTypeId: roomId, roomNumber: "D1", operationalStatus: "in_service" });
    const b = await createRoomUnit(mongo.db, { roomTypeId: roomId, roomNumber: "D2", operationalStatus: "in_service" });
    unitA = a._id.toString();
    unitB = b._id.toString();
    const villa = await upsertVillaConfiguration(mongo.db, {
      name: "Entire Villa",
      enabled: true,
      includedUnitIds: [unitA, unitB],
      excludedUnitIds: [],
      mappingApproved: true,
      maxGuests: 8,
      basePriceMinor: 40000,
      currency: "USD",
    });
    villaId = villa._id.toString();
    const standard = await createRatePlan(
      mongo.db,
      { publicName: "Standard Rate", code: "STD_CAL", pricingMode: "room_base", applicableRoomTypeIds: [roomId], appliesToEntireVilla: true, villaConfigurationId: villaId, ...completePolicies() },
      actor
    );
    planId = (await activateRatePlan(mongo.db, standard.id, actor, standard.version)).id;
    const derived = await createRatePlan(
      mongo.db,
      {
        publicName: "Non-refundable",
        code: "NR_CAL",
        pricingMode: "derived_percent",
        parentRatePlanId: planId,
        adjustmentDirection: "decrease",
        adjustmentPercent: 10,
        applicableRoomTypeIds: [roomId],
        ...completePolicies(),
      },
      actor
    );
    derivedId = (await activateRatePlan(mongo.db, derived.id, actor, derived.version)).id;
    await createSeasonalRate(
      mongo.db,
      {
        name: "Synthetic Peak",
        code: "PEAK_CAL",
        startDate: "2026-08-11",
        endDate: "2026-08-11",
        applicableRoomTypeIds: [roomId],
        applicableRatePlanIds: [planId],
        adjustmentType: "fixed_nightly",
        amountMinor: 15000,
        currency: "USD",
        priority: 10,
        lifecycleStatus: "active",
      },
      actor
    );
    await saveDailyOverride(
      mongo.db,
      { roomTypeId: roomId, ratePlanId: planId, dateKey: "2026-08-12", amountMinor: 18000, currency: "USD" },
      actor
    );
  }, 120000);

  afterAll(async () => {
    await mongo.stop();
  });

  it("loads a batched calendar and preserves historical bookings and legacy blocks", async () => {
    const started = Date.now();
    const calendar = await loadCalendar(mongo.db, { startDate: "2026-08-10", view: "28", currency: "USD" });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(calendar.dates).toHaveLength(28);
    expect(calendar.inventoryV2Enabled).toBe(false);
    expect(calendar.notice).toContain("Inventory V2 is disabled");
    const group = calendar.groups.find((item) => item.id === roomId);
    const standard = group?.rates.find((row) => row.ratePlanId === planId);
    const amounts = ["2026-08-10", "2026-08-11", "2026-08-12"].map(
      (dateKey) => (standard?.cells.find((cell) => "effectiveAmountMinor" in cell && cell.dateKey === dateKey) as { effectiveAmountMinor: number }).effectiveAmountMinor
    );
    expect(amounts).toEqual([10000, 15000, 18000]);
    const derived = group?.rates.find((row) => row.ratePlanId === derivedId);
    const derivedNight = derived?.cells.find((cell) => cell.dateKey === "2026-08-10") as { effectiveAmountMinor: number };
    expect(derivedNight.effectiveAmountMinor).toBe(9000);
    const blocked = group?.inventory.find((row) => row.dateKey === "2026-08-12") as { legacyLiveAvailable: number; configuredCapacity: number };
    expect(blocked.legacyLiveAvailable).toBe(0);
    expect(blocked.configuredCapacity).toBe(2);
    const historical = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ guestName: "Historical Guest" });
    expect(historical?.totalPrice).toBe(300);
    const preview = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      bookingDate: "2026-08-01",
      guests: 2,
      currency: "USD",
      ratePlanIds: [planId],
    });
    expect(preview.results[0].nightlyBreakdown.map((night: { accommodationMinor: number }) => night.accommodationMinor)).toEqual([
      10000, 15000, 18000,
    ]);
    expect(preview.results[0].accommodationSubtotalMinor).toBe(43000);
  });

  it("saves a single override with stale-version protection", async () => {
    await saveCalendarOverride(
      mongo.db,
      { dateKey: "2026-08-14", roomTypeId: roomId, ratePlanId: planId, amountMinor: 18000, currency: "USD" },
      actor
    );
    await expect(
      saveCalendarOverride(
        mongo.db,
        { dateKey: "2026-08-14", roomTypeId: roomId, ratePlanId: planId, amountMinor: 19000, currency: "USD", version: 99 },
        actor
      )
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
  });

  it("previews and applies a bulk 10% increase idempotently and rejects stale previews", async () => {
    const preview = await previewBulkUpdate(mongo.db, {
      roomTypeIds: [roomId],
      ratePlanIds: [planId],
      dates: ["2026-08-10"],
      operation: "increase_percent",
      percent: 10,
      currency: "USD",
    });
    expect(preview.cells[0].currentEffectiveMinor).toBe(10000);
    expect(preview.cells[0].proposedMinor).toBe(11000);
    const applied = await applyBulkUpdate(
      mongo.db,
      {
        roomTypeIds: [roomId],
        ratePlanIds: [planId],
        dates: ["2026-08-10"],
        operation: "increase_percent",
        percent: 10,
        currency: "USD",
        previewFingerprint: preview.fingerprint,
        idempotencyKey: "bulk-10-percent-1",
        confirm: true,
      },
      actor
    );
    expect(applied.applied).toBe(1);
    const retry = await applyBulkUpdate(
      mongo.db,
      {
        roomTypeIds: [roomId],
        ratePlanIds: [planId],
        dates: ["2026-08-10"],
        operation: "increase_percent",
        percent: 10,
        currency: "USD",
        previewFingerprint: preview.fingerprint,
        idempotencyKey: "bulk-10-percent-1",
        confirm: true,
      },
      actor
    );
    expect(retry.applied).toBe(1);
    const after = await loadCalendar(mongo.db, { startDate: "2026-08-10", view: "7" });
    const cell = after.groups
      .find((item) => item.id === roomId)
      ?.rates.find((row) => row.ratePlanId === planId)
      ?.cells.find((item) => item.dateKey === "2026-08-10") as { effectiveAmountMinor: number };
    expect(cell.effectiveAmountMinor).toBe(11000);

    const stalePreview = await previewBulkUpdate(mongo.db, {
      roomTypeIds: [roomId],
      ratePlanIds: [planId],
      dates: ["2026-08-15"],
      operation: "set_fixed",
      amountMinor: 20000,
      currency: "USD",
    });
    await saveDailyOverride(
      mongo.db,
      { roomTypeId: roomId, ratePlanId: planId, dateKey: "2026-08-15", amountMinor: 17500, currency: "USD" },
      actor
    );
    await expect(
      applyBulkUpdate(
        mongo.db,
        {
          roomTypeIds: [roomId],
          ratePlanIds: [planId],
          dates: ["2026-08-15"],
          operation: "set_fixed",
          amountMinor: 20000,
          currency: "USD",
          previewFingerprint: stalePreview.fingerprint,
          idempotencyKey: "bulk-stale-1",
          confirm: true,
        },
        actor
      )
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
  });

  it("evaluates calendar restrictions and villa shared inventory conflicts", async () => {
    await createRestriction(
      mongo.db,
      {
        roomTypeId: roomId,
        startDate: "2026-08-10",
        endDate: "2026-08-12",
        minStay: 3,
        closedToArrival: false,
        closedToDeparture: false,
        stopSell: false,
        lifecycleStatus: "active",
      },
      actor
    );
    const rules = await loadActiveRestrictions(mongo.db, "2026-08-10", "2026-08-13");
    const twoNight = evaluateStayAgainstCalendarRestrictions({
      checkIn: "2026-08-10",
      checkOut: "2026-08-12",
      rules,
      roomTypeId: roomId,
      globalMaxStayNights: 30,
    });
    expect(twoNight.ok).toBe(false);
    const threeNight = evaluateStayAgainstCalendarRestrictions({
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      rules,
      roomTypeId: roomId,
      globalMaxStayNights: 30,
    });
    expect(threeNight.ok).toBe(true);
    await createRestriction(
      mongo.db,
      {
        roomTypeId: roomId,
        ratePlanId: planId,
        startDate: "2026-08-16",
        endDate: "2026-08-16",
        minStay: 4,
        stopSell: true,
        closedToArrival: true,
        closedToDeparture: true,
        lifecycleStatus: "active",
      },
      actor
    );
    const restrictedCalendar = await loadCalendar(mongo.db, { startDate: "2026-08-16", view: "7" });
    const restrictedGroup = restrictedCalendar.groups.find((item) => item.id === roomId);
    const restrictedNight = restrictedGroup?.restrictions.find((_, index) => restrictedCalendar.dates[index] === "2026-08-16");
    expect(restrictedNight?.minStay).toBe(4);
    expect(restrictedNight?.stopSell).toBe(true);

    const before = await countInventoryWrites(mongo.db);
    await allocateMultipleRooms(mongo.client, mongo.db, {
      reservationId: new ObjectId().toString(),
      checkInKey: "2026-08-20",
      checkOutKey: "2026-08-22",
      lines: [{ roomTypeId: roomId, quantity: 1 }],
      allocationType: "reservation",
      status: "confirmed",
    });
    await expect(
      allocateEntireVilla(mongo.client, mongo.db, {
        reservationId: new ObjectId().toString(),
        checkInKey: "2026-08-20",
        checkOutKey: "2026-08-22",
        allocationType: "reservation",
        status: "confirmed",
      })
    ).rejects.toBeInstanceOf(DomainError);
    await createUnitBlocks(mongo.client, mongo.db, {
      unitIds: [unitB],
      checkInKey: "2026-08-23",
      checkOutKey: "2026-08-24",
      allocationType: "maintenance",
      reason: "Synthetic maintenance",
    });
    const calendar = await loadCalendar(mongo.db, { startDate: "2026-08-20", view: "7" });
    const villa = calendar.groups.find((item) => item.kind === "entire_villa");
    const villaNight = villa?.inventory.find((row) => row.dateKey === "2026-08-20") as { remainingSimulated: number };
    expect(villaNight.remainingSimulated).toBe(0);
    const after = await countInventoryWrites(mongo.db);
    expect(after.bookings).toBe(before.bookings);
    const historical = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ guestName: "Historical Guest" });
    expect(historical?.totalPrice).toBe(300);
  });
});
