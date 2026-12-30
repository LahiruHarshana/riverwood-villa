import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTestMongo, type TestMongo } from "../helpers/mongo-test";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import {
  activateRatePlan,
  archiveRatePlan,
  createRatePlan,
  duplicateRatePlan,
  updateRatePlan,
} from "@/lib/services/rate-plans";
import { countInventoryWrites, previewPricing } from "@/lib/services/pricing-preview";
import { DomainError } from "@/lib/domain/errors";
import { initializeBookingSettings } from "@/lib/services/booking-settings";

const actor = "rate-plan-tester";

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

describe("rate plan persistence and preview", () => {
  let mongo: TestMongo;
  let roomId: string;
  let villaId: string;

  beforeAll(async () => {
    mongo = await createTestMongo("rateplans");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" } as never,
      { $set: { taxPercent: 0, serviceChargePercent: 0, checkInTime: "14:00" } }
    );
    const roomInsert = await mongo.db.collection(roomsCollectionName()).insertOne({
      name: "Deluxe River View Double Room",
      slug: "deluxe-river-view-double-room",
      description: "Synthetic isolated test room",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 2,
      bedrooms: 1,
      bathrooms: 1,
      amenities: [],
      images: [],
      isAvailable: true,
      status: "active",
      createdAt: new Date(),
    });
    roomId = roomInsert.insertedId.toString();
    const villaInsert = await mongo.db.collection(COLLECTION_NAMES.villaConfigurations).insertOne({
      name: "Entire Villa",
      enabled: false,
      includedUnitIds: [],
      excludedUnitIds: [],
      configurationVersion: 1,
      mappingApproved: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    villaId = villaInsert.insertedId.toString();
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertOne({
      guestName: "Historical Guest",
      totalPrice: 300,
      pricePerNight: 100,
      nights: 3,
      status: "confirmed",
      createdAt: new Date("2025-01-01"),
    });
  });

  afterAll(async () => {
    await mongo.stop();
  });

  it("creates drafts, edits, activates, and rejects duplicate codes", async () => {
    const draft = await createRatePlan(
      mongo.db,
      { publicName: "Draft Standard", code: "DRAFT_STD", pricingMode: "room_base", applicableRoomTypeIds: [roomId] },
      actor
    );
    expect(draft.lifecycleStatus).toBe("draft");
    expect(draft.publicBookingEnabled).toBe(false);

    const edited = await updateRatePlan(
      mongo.db,
      draft.id,
      { publicName: "Standard Rate", code: "STANDARD", version: draft.version, applicableRoomTypeIds: [roomId], ...completePolicies() },
      actor
    );
    expect(edited.publicName).toBe("Standard Rate");

    await expect(
      createRatePlan(mongo.db, { publicName: "Copy", code: "standard", applicableRoomTypeIds: [roomId] }, actor)
    ).rejects.toMatchObject({ code: "DUPLICATE_CODE" });

    const activated = await activateRatePlan(mongo.db, edited.id, actor, edited.version);
    expect(activated.lifecycleStatus).toBe("active");
    expect(activated.publicBookingEnabled).toBe(false);
  });

  it("protects concurrent duplicate creation", async () => {
    const payload = { publicName: "Concurrent", code: "CONCURRENT_CODE", applicableRoomTypeIds: [roomId] };
    const results = await Promise.allSettled([
      createRatePlan(mongo.db, payload, actor),
      createRatePlan(mongo.db, payload, actor),
    ]);
    const fulfilled = results.filter((item) => item.status === "fulfilled");
    const rejected = results.filter((item) => item.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
  });

  it("calculates fixture prices, parent updates, restrictions and historical preservation", async () => {
    const standard = await createRatePlan(
      mongo.db,
      {
        publicName: "Standard Rate Fixture",
        code: "STD_FIX",
        pricingMode: "room_base",
        applicableRoomTypeIds: [roomId],
        ...completePolicies(),
      },
      actor
    );
    const standardActive = await activateRatePlan(mongo.db, standard.id, actor, standard.version);

    const nonRefundable = await createRatePlan(
      mongo.db,
      {
        publicName: "Non-refundable",
        code: "NR_FIX",
        pricingMode: "derived_percent",
        parentRatePlanId: standardActive.id,
        adjustmentDirection: "decrease",
        adjustmentPercent: 15,
        applicableRoomTypeIds: [roomId],
        ...completePolicies(),
      },
      actor
    );
    const breakfast = await createRatePlan(
      mongo.db,
      {
        publicName: "Breakfast Included",
        code: "BB_FIX",
        pricingMode: "derived_fixed",
        parentRatePlanId: standardActive.id,
        adjustmentDirection: "increase",
        adjustmentAmountMinor: 1500,
        applicableRoomTypeIds: [roomId],
        ...completePolicies(),
      },
      actor
    );
    const breakfastActive = await activateRatePlan(mongo.db, breakfast.id, actor, breakfast.version);
    const breakfastNr = await createRatePlan(
      mongo.db,
      {
        publicName: "Breakfast Non-refundable",
        code: "BBNR_FIX",
        pricingMode: "derived_percent",
        parentRatePlanId: breakfastActive.id,
        adjustmentDirection: "decrease",
        adjustmentPercent: 10,
        applicableRoomTypeIds: [roomId],
        ...completePolicies(),
      },
      actor
    );
    const earlyBird = await createRatePlan(
      mongo.db,
      {
        publicName: "Early Bird",
        code: "EB_FIX",
        pricingMode: "derived_percent",
        parentRatePlanId: standardActive.id,
        adjustmentDirection: "decrease",
        adjustmentPercent: 20,
        applicableRoomTypeIds: [roomId],
        restrictions: { minAdvanceDays: 30 },
        ...completePolicies(),
      },
      actor
    );
    const longStay = await createRatePlan(
      mongo.db,
      {
        publicName: "Long Stay",
        code: "LS_FIX",
        pricingMode: "derived_percent",
        parentRatePlanId: standardActive.id,
        adjustmentDirection: "decrease",
        adjustmentPercent: 25,
        applicableRoomTypeIds: [roomId],
        restrictions: { minNights: 7 },
        ...completePolicies(),
      },
      actor
    );

    await activateRatePlan(mongo.db, nonRefundable.id, actor, nonRefundable.version);
    await activateRatePlan(mongo.db, breakfastNr.id, actor, breakfastNr.version);
    await activateRatePlan(mongo.db, earlyBird.id, actor, earlyBird.version);
    await activateRatePlan(mongo.db, longStay.id, actor, longStay.version);

    const beforeWrites = await countInventoryWrites(mongo.db);
    const preview = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      bookingDate: "2026-07-01",
      guests: 2,
      currency: "USD",
      ratePlanIds: [standardActive.id, nonRefundable.id, breakfastActive.id, breakfastNr.id, earlyBird.id, longStay.id],
    });
    const afterWrites = await countInventoryWrites(mongo.db);
    expect(afterWrites).toEqual(beforeWrites);

    const byName = Object.fromEntries(preview.results.map((row) => [row.publicName, row]));
    expect(byName["Standard Rate Fixture"].quotedNightlyMinor).toBe(10000);
    expect(byName["Standard Rate Fixture"].totalMinor).toBe(30000);
    expect(byName["Non-refundable"].quotedNightlyMinor).toBe(8500);
    expect(byName["Non-refundable"].totalMinor).toBe(25500);
    expect(byName["Breakfast Included"].quotedNightlyMinor).toBe(11500);
    expect(byName["Breakfast Included"].totalMinor).toBe(34500);
    expect(byName["Breakfast Non-refundable"].quotedNightlyMinor).toBe(10350);
    expect(byName["Breakfast Non-refundable"].totalMinor).toBe(31050);
    expect(byName["Early Bird"].eligible).toBe(true);
    expect(byName["Long Stay"].eligible).toBe(false);

    const earlyIneligible = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      bookingDate: "2026-08-01",
      guests: 2,
      currency: "USD",
      ratePlanIds: [earlyBird.id],
    });
    expect(earlyIneligible.results[0].eligible).toBe(false);

    const longStayOk = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-17",
      bookingDate: "2026-07-01",
      guests: 2,
      currency: "USD",
      ratePlanIds: [longStay.id],
    });
    expect(longStayOk.results[0].eligible).toBe(true);
    expect(longStayOk.results[0].totalMinor).toBe(52500);

    await mongo.db.collection(roomsCollectionName()).updateOne({ _id: new ObjectId(roomId) }, { $set: { pricePerNight: 120 } });
    const updated = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      bookingDate: "2026-07-01",
      guests: 2,
      currency: "USD",
      ratePlanIds: [standardActive.id, nonRefundable.id, breakfastActive.id, breakfastNr.id],
    });
    const updatedByName = Object.fromEntries(updated.results.map((row) => [row.publicName, row]));
    expect(updatedByName["Standard Rate Fixture"].quotedNightlyMinor).toBe(12000);
    expect(updatedByName["Non-refundable"].quotedNightlyMinor).toBe(10200);
    expect(updatedByName["Breakfast Included"].quotedNightlyMinor).toBe(13500);
    expect(updatedByName["Breakfast Non-refundable"].quotedNightlyMinor).toBe(12150);

    const historical = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ guestName: "Historical Guest" });
    expect(historical?.totalPrice).toBe(300);
  });

  it("rejects cycles, stale versions, invalid rooms, unsafe archive and supports duplication", async () => {
    const parent = await createRatePlan(
      mongo.db,
      { publicName: "Parent Plan", code: "PARENT_SAFE", pricingMode: "room_base", applicableRoomTypeIds: [roomId], ...completePolicies() },
      actor
    );
    const child = await createRatePlan(
      mongo.db,
      {
        publicName: "Child Plan",
        code: "CHILD_SAFE",
        pricingMode: "derived_fixed",
        parentRatePlanId: parent.id,
        adjustmentDirection: "increase",
        adjustmentAmountMinor: 500,
        applicableRoomTypeIds: [roomId],
        ...completePolicies(),
      },
      actor
    );

    await expect(
      updateRatePlan(mongo.db, parent.id, { parentRatePlanId: child.id, pricingMode: "derived_percent", adjustmentDirection: "decrease", adjustmentPercent: 5, version: parent.version }, actor)
    ).rejects.toBeInstanceOf(DomainError);

    await expect(archiveRatePlan(mongo.db, parent.id, actor, parent.version)).rejects.toMatchObject({ code: "DEPENDENCY_CONFLICT" });

    await expect(updateRatePlan(mongo.db, child.id, { publicName: "Child Plan", version: 0 }, actor)).rejects.toMatchObject({
      code: "STALE_VERSION",
    });

    await expect(
      createRatePlan(mongo.db, { publicName: "Bad Room", code: "BAD_ROOM", applicableRoomTypeIds: [new ObjectId().toString()] }, actor)
    ).rejects.toMatchObject({ code: "MISSING_ROOM_TYPE" });

    const copy = await duplicateRatePlan(mongo.db, child.id, actor);
    expect(copy.id).not.toBe(child.id);
    expect(copy.lifecycleStatus).toBe("draft");
    expect(copy.code).not.toBe(child.code);
  });

  it("protects concurrent graph updates from creating a cycle", async () => {
    const planA = await createRatePlan(
      mongo.db,
      { publicName: "Cycle A", code: "CYCLE_A", pricingMode: "room_base", applicableRoomTypeIds: [roomId], ...completePolicies() },
      actor
    );
    const planB = await createRatePlan(
      mongo.db,
      { publicName: "Cycle B", code: "CYCLE_B", pricingMode: "room_base", applicableRoomTypeIds: [roomId], ...completePolicies() },
      actor
    );

    const results = await Promise.allSettled([
      updateRatePlan(
        mongo.db,
        planA.id,
        {
          pricingMode: "derived_percent",
          parentRatePlanId: planB.id,
          adjustmentDirection: "decrease",
          adjustmentPercent: 5,
          version: planA.version,
        },
        actor
      ),
      updateRatePlan(
        mongo.db,
        planB.id,
        {
          pricingMode: "derived_percent",
          parentRatePlanId: planA.id,
          adjustmentDirection: "decrease",
          adjustmentPercent: 5,
          version: planB.version,
        },
        actor
      ),
    ]);

    const stored = await mongo.db.collection(COLLECTION_NAMES.ratePlans).find({ code: { $in: ["CYCLE_A", "CYCLE_B"] } }).toArray();
    const byCode = Object.fromEntries(stored.map((plan) => [plan.code, plan]));
    const aParent = byCode.CYCLE_A.parentRatePlanId?.toString() ?? null;
    const bParent = byCode.CYCLE_B.parentRatePlanId?.toString() ?? null;
    const cycle = aParent === planB.id && bParent === planA.id;
    expect(cycle).toBe(false);
    expect(results.some((item) => item.status === "rejected")).toBe(true);
  });

  it("flags missing villa base price and missing FX", async () => {
    const villaPlan = await createRatePlan(
      mongo.db,
      {
        publicName: "Villa Standard",
        code: "VILLA_STD",
        pricingMode: "room_base",
        appliesToEntireVilla: true,
        villaConfigurationId: villaId,
        ...completePolicies(),
      },
      actor
    );
    const preview = await previewPricing(mongo.db, {
      accommodation: { kind: "entire_villa", villaConfigurationId: villaId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      bookingDate: "2026-07-01",
      guests: 2,
      currency: "USD",
      ratePlanIds: [villaPlan.id],
    });
    expect(preview.results[0].eligible).toBe(false);
    expect(preview.results[0].ineligibilityReasons.join(" ")).toMatch(/villa/i);

    await mongo.db.collection(COLLECTION_NAMES.villaConfigurations).updateOne(
      { _id: new ObjectId(villaId) },
      { $set: { basePriceMinor: 40000, currency: "USD" } }
    );
    const villaOk = await previewPricing(mongo.db, {
      accommodation: { kind: "entire_villa", villaConfigurationId: villaId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      bookingDate: "2026-07-01",
      guests: 2,
      currency: "USD",
      ratePlanIds: [villaPlan.id],
    });
    expect(villaOk.results[0].quotedNightlyMinor).toBe(40000);

    const fxPreview = await previewPricing(mongo.db, {
      accommodation: { kind: "entire_villa", villaConfigurationId: villaId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      bookingDate: "2026-07-01",
      guests: 2,
      currency: "LKR",
      ratePlanIds: [villaPlan.id],
    });
    expect(fxPreview.results[0].eligible).toBe(false);
  });
});
