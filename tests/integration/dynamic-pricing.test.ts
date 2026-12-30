import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestMongo, type TestMongo } from "../helpers/mongo-test";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { verifyDynamicPricingIndexes } from "@/lib/db/dynamic-pricing-indexes";
import { activateRatePlan, createRatePlan } from "@/lib/services/rate-plans";
import {
  createOccupancyRule,
  createSeasonalRate,
  saveDailyOverride,
  saveWeekendPricing,
  updateSeasonalRate,
} from "@/lib/services/dynamic-pricing";
import { countInventoryWrites, previewPricing } from "@/lib/services/pricing-preview";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { DomainError } from "@/lib/domain/errors";

const actor = "dynamic-pricing-tester";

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

describe("dynamic pricing persistence and preview", () => {
  let mongo: TestMongo;
  let roomId: string;
  let planId: string;
  let derivedId: string;

  beforeAll(async () => {
    mongo = await createTestMongo("dynamic");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" } as never,
      {
        $set: {
          taxPercent: 0,
          serviceChargePercent: 0,
          propertyTimezone: "Asia/Colombo",
          exchangeRates: [{ from: "USD", to: "LKR", rate: "300", updatedAt: "2026-01-01T00:00:00.000Z" }],
        },
      }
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
    const standard = await createRatePlan(
      mongo.db,
      {
        publicName: "Standard Rate",
        code: "STD_DYN",
        pricingMode: "room_base",
        applicableRoomTypeIds: [roomId],
        ...completePolicies(),
      },
      actor
    );
    planId = (await activateRatePlan(mongo.db, standard.id, actor, standard.version)).id;
    const derived = await createRatePlan(
      mongo.db,
      {
        publicName: "Non-refundable",
        code: "NR_DYN",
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
  });

  afterAll(async () => {
    await mongo.stop();
  });

  it("verifies isolated indexes and preserves historical bookings", async () => {
    const indexes = await verifyDynamicPricingIndexes(mongo.db);
    expect(indexes.ok).toBe(true);
    const historical = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ guestName: "Historical Guest" });
    expect(historical?.totalPrice).toBe(300);
  });

  it("rejects equal-priority season overlaps and stale versions", async () => {
    const first = await createSeasonalRate(
      mongo.db,
      {
        name: "Synthetic Peak A",
        code: "PEAK_A",
        startDate: "2026-08-11",
        endDate: "2026-08-12",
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
    await expect(
      createSeasonalRate(
        mongo.db,
        {
          name: "Synthetic Peak B",
          code: "PEAK_B",
          startDate: "2026-08-12",
          endDate: "2026-08-13",
          applicableRoomTypeIds: [roomId],
          applicableRatePlanIds: [planId],
          adjustmentType: "fixed_nightly",
          amountMinor: 16000,
          currency: "USD",
          priority: 10,
          lifecycleStatus: "active",
        },
        actor
      )
    ).rejects.toMatchObject({ code: "CONFIGURATION_CONFLICT" });

    await expect(
      updateSeasonalRate(mongo.db, first.id, { name: "Stale", version: 99, startDate: first.startDate, endDate: first.endDate, applicableRoomTypeIds: [roomId] }, actor)
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("calculates the 100/150/180 fixture, occupancy extras, derived plans and LKR conversion", async () => {
    await saveDailyOverride(
      mongo.db,
      {
        roomTypeId: roomId,
        ratePlanId: planId,
        dateKey: "2026-08-12",
        amountMinor: 18000,
        currency: "USD",
      },
      actor
    );
    await createOccupancyRule(
      mongo.db,
      {
        name: "Fixture occupancy",
        roomTypeId: roomId,
        includedGuests: 2,
        extraAdultAmountMinor: 1000,
        chargeBasis: "per_night",
        currency: "USD",
        lifecycleStatus: "active",
      },
      actor
    );

    const before = await countInventoryWrites(mongo.db);
    const preview = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      bookingDate: "2026-08-01",
      guests: 4,
      adults: 4,
      children: 0,
      currency: "USD",
      ratePlanIds: [planId],
    });
    const after = await countInventoryWrites(mongo.db);
    expect(after).toEqual(before);

    const row = preview.results[0];
    expect(row.eligible).toBe(true);
    expect(row.nightlyBreakdown.map((night: { accommodationMinor: number }) => night.accommodationMinor)).toEqual([
      10000, 15000, 18000,
    ]);
    expect(row.staySubtotalMinor).toBe(49000);
    expect(row.nights).toBe(3);

    const derivedPreview = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-11",
      bookingDate: "2026-08-01",
      guests: 2,
      adults: 2,
      children: 0,
      currency: "USD",
      ratePlanIds: [derivedId],
    });
    expect(derivedPreview.results[0].nightlyBreakdown[0].accommodationMinor).toBe(9000);

    const lkr = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-11",
      bookingDate: "2026-08-01",
      guests: 2,
      adults: 2,
      children: 0,
      currency: "LKR",
      ratePlanIds: [planId],
    });
    expect(lkr.results[0].eligible).toBe(true);
    expect(lkr.results[0].nightlyBreakdown[0].accommodationMinor).toBe(3000000);

    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" } as never,
      { $set: { exchangeRates: [] } }
    );
    const missingFx = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-10",
      checkOut: "2026-08-11",
      bookingDate: "2026-08-01",
      guests: 2,
      currency: "LKR",
      ratePlanIds: [planId],
    });
    expect(missingFx.results[0].eligible).toBe(false);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" } as never,
      { $set: { exchangeRates: [{ from: "USD", to: "LKR", rate: "300", updatedAt: "2026-01-01T00:00:00.000Z" }] } }
    );
  });

  it("protects concurrent daily override writes", async () => {
    const payload = {
      roomTypeId: roomId,
      ratePlanId: planId,
      dateKey: "2026-09-01",
      amountMinor: 12500,
      currency: "USD",
    };
    const results = await Promise.allSettled([
      saveDailyOverride(mongo.db, payload, actor),
      saveDailyOverride(mongo.db, payload, actor),
    ]);
    const fulfilled = results.filter((item) => item.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
    const stored = await mongo.db.collection(COLLECTION_NAMES.dailyRates).countDocuments({ dateKey: "2026-09-01" });
    expect(stored).toBe(1);
  });

  it("applies weekend pricing on Friday using property calendar dates", async () => {
    await saveWeekendPricing(
      mongo.db,
      {
        enabled: true,
        weekdays: [5, 6],
        adjustmentType: "percent",
        adjustmentDirection: "increase",
        percent: 10,
        currency: "USD",
        stackingPolicy: "skip_when_season",
        lifecycleStatus: "active",
      },
      actor
    );
    const preview = await previewPricing(mongo.db, {
      accommodation: { kind: "room_type", roomTypeId: roomId },
      checkIn: "2026-08-14",
      checkOut: "2026-08-15",
      bookingDate: "2026-08-01",
      guests: 2,
      adults: 2,
      children: 0,
      currency: "USD",
      ratePlanIds: [planId],
    });
    expect(preview.results[0].nightlyBreakdown[0].accommodationMinor).toBe(11000);
    expect(preview.timezone).toBe("Asia/Colombo");
  });

  it("rejects invalid guest counts", async () => {
    await expect(
      previewPricing(mongo.db, {
        accommodation: { kind: "room_type", roomTypeId: roomId },
        checkIn: "2026-08-10",
        checkOut: "2026-08-11",
        bookingDate: "2026-08-01",
        guests: 9,
        adults: 9,
        currency: "USD",
        ratePlanIds: [planId],
      })
    ).rejects.toThrow(/capacity/);
  });
});
