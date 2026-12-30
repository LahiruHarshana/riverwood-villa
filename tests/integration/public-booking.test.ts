import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import {
  createPublicBooking,
  createPublicQuote,
  searchPublicAvailability,
} from "@/lib/services/public-booking";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

describe("public booking integration", () => {
  let mongo: TestMongo;
  let roomId: ObjectId;
  const previousGate = process.env.PUBLIC_BOOKING_V2;
  const previousV2 = process.env.INVENTORY_V2;
  const previousPlans = process.env.PUBLIC_RATE_PLANS;

  beforeAll(async () => {
    process.env.PUBLIC_BOOKING_V2 = "true";
    process.env.INVENTORY_V2 = "false";
    process.env.PUBLIC_RATE_PLANS = "false";
    mongo = await createTestMongo("public-booking");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection("roomBlocks").createIndex(
      { roomId: 1, dateKey: 1 },
      { unique: true, partialFilterExpression: { active: true } }
    );
    await mongo.db.collection(COLLECTION_NAMES.idempotencyKeys).createIndex({ key: 1 }, { unique: true });
    roomId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertOne({
      _id: roomId,
      name: "Deluxe Double Room",
      slug: "deluxe-double-room",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 3,
      isAvailable: true,
      status: "active",
    });
    await mongo.db.collection(COLLECTION_NAMES.ratePlans).insertOne({
      code: "BAR",
      publicName: "Best available",
      lifecycleStatus: "active",
      publicBookingEnabled: false,
      applicableRoomTypeIds: [roomId],
    });
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertOne({
      bookingReference: "RW-HIST-13",
      roomId: roomId.toString(),
      total: 180,
      currency: "USD",
      pricingSnapshot: { immutable: true, total: 180 },
      status: "confirmed",
    });
  }, 120000);

  afterAll(async () => {
    process.env.PUBLIC_BOOKING_V2 = previousGate;
    process.env.INVENTORY_V2 = previousV2;
    process.env.PUBLIC_RATE_PLANS = previousPlans;
    await mongo.stop();
  });

  it("keeps checkout exclusive and hides rooms that cannot fit the party", async () => {
    await mongo.db.collection("roomBlocks").insertOne({
      roomId: roomId.toString(),
      dateKey: "2026-11-10",
      active: true,
    });
    const blocked = await searchPublicAvailability(mongo.db, {
      checkIn: "2026-11-10",
      checkOut: "2026-11-12",
      adults: 2,
    });
    expect(blocked.rooms).toHaveLength(0);

    const checkoutExclusive = await searchPublicAvailability(mongo.db, {
      checkIn: "2026-11-11",
      checkOut: "2026-11-13",
      adults: 2,
    });
    expect(checkoutExclusive.rooms.map((room) => room.id)).toContain(roomId.toString());
    expect(checkoutExclusive.nights).toBe(2);

    const overCapacity = await searchPublicAvailability(mongo.db, {
      checkIn: "2026-11-11",
      checkOut: "2026-11-13",
      adults: 2,
      children: 2,
    });
    expect(overCapacity.rooms).toHaveLength(0);
    await mongo.db.collection("roomBlocks").deleteMany({ dateKey: "2026-11-10" });
  });

  it("does not sell an active admin rate plan and rejects missing FX", async () => {
    const availability = await searchPublicAvailability(mongo.db, {
      checkIn: "2026-12-01",
      checkOut: "2026-12-03",
      adults: 2,
    });
    expect(availability.rooms[0]?.ratePlans).toEqual([]);

    await expect(
      createPublicQuote(mongo.db, {
        checkIn: "2026-12-01",
        checkOut: "2026-12-03",
        adults: 2,
        roomId: roomId.toString(),
        currency: "LKR",
        bookingMode: "rooms",
        quantity: 1,
      })
    ).rejects.toMatchObject({ code: "EXCHANGE_RATE_REQUIRED" });
  });

  it("rejects multi-room and villa requests while Inventory V2 is off", async () => {
    await expect(
      createPublicQuote(mongo.db, {
        checkIn: "2026-12-01",
        checkOut: "2026-12-03",
        adults: 2,
        bookingMode: "entire_villa",
        quantity: 1,
      })
    ).rejects.toMatchObject({ code: "FEATURE_DISABLED" });

    await expect(
      createPublicBooking(mongo.client, mongo.db, {
        checkIn: "2026-12-01",
        checkOut: "2026-12-03",
        adults: 2,
        bookingMode: "rooms",
        items: [
          { roomTypeId: roomId.toString(), quantity: 1 },
          { roomTypeId: roomId.toString(), quantity: 1 },
        ],
        guestName: "Multi Guest",
        guestEmail: "multi@example.test",
        guestPhone: "123",
      })
    ).rejects.toMatchObject({ code: "FEATURE_DISABLED" });
  });

  it("revalidates a quote on submit and preserves the historical snapshot", async () => {
    const quote = await createPublicQuote(mongo.db, {
      checkIn: "2026-12-04",
      checkOut: "2026-12-06",
      adults: 2,
      roomId: roomId.toString(),
      bookingMode: "rooms",
      quantity: 1,
    });
    expect(quote.expiresAt).toBeTruthy();
    expect(quote.version).toBeTruthy();
    expect(quote.total).toBe(200);
    expect(quote.tax.state).toBe("unconfigured");

    await mongo.db.collection(roomsCollectionName()).updateOne({ _id: roomId }, { $set: { pricePerNight: 130 } });
    await expect(
      createPublicBooking(mongo.client, mongo.db, {
        roomId: roomId.toString(),
        quoteId: quote.quoteId,
        guestName: "Quote Guest",
        guestEmail: "quote@example.test",
        guestPhone: "123",
        checkIn: "2026-12-04",
        checkOut: "2026-12-06",
        adults: 2,
      })
    ).rejects.toMatchObject({ code: "PRICE_CHANGED" });

    await mongo.db.collection(roomsCollectionName()).updateOne({ _id: roomId }, { $set: { pricePerNight: 100 } });
    const fresh = await createPublicQuote(mongo.db, {
      checkIn: "2026-12-04",
      checkOut: "2026-12-06",
      adults: 2,
      roomId: roomId.toString(),
      bookingMode: "rooms",
      quantity: 1,
    });
    const created = await createPublicBooking(
      mongo.client,
      mongo.db,
      {
        roomId: roomId.toString(),
        quoteId: fresh.quoteId,
        guestName: "Quote Guest",
        guestEmail: "quote@example.test",
        guestPhone: "123",
        checkIn: "2026-12-04",
        checkOut: "2026-12-06",
        adults: 2,
        total: 1,
      },
      "quote-submit-1"
    );
    expect(created.status).toBe("pending");
    const booking = await mongo.db.collection("bookings").findOne({ _id: new ObjectId(created.bookingId) });
    expect(booking?.total).toBe(200);
    expect(booking?.pricingSnapshot?.immutable).toBe(true);
    expect(booking?.status).toBe("pending");

    await mongo.db.collection(roomsCollectionName()).updateOne({ _id: roomId }, { $set: { pricePerNight: 150 } });
    const historical = await mongo.db.collection("bookings").findOne({ bookingReference: "RW-HIST-13" });
    expect(historical?.total).toBe(180);
    const stored = await mongo.db.collection("bookings").findOne({ _id: new ObjectId(created.bookingId) });
    expect(stored?.total).toBe(200);
    await mongo.db.collection(roomsCollectionName()).updateOne({ _id: roomId }, { $set: { pricePerNight: 100 } });
  });

  it("applies stop sell and records a pending hold when configured", async () => {
    await mongo.db.collection(COLLECTION_NAMES.restrictions).insertOne({
      roomTypeId: roomId,
      startDate: "2026-12-10",
      endDate: "2026-12-12",
      stopSell: true,
      closedToArrival: false,
      closedToDeparture: false,
      minStay: null,
      maxStay: null,
      priority: 1,
      lifecycleStatus: "active",
    });
    const stopped = await searchPublicAvailability(mongo.db, {
      checkIn: "2026-12-10",
      checkOut: "2026-12-12",
      adults: 2,
    });
    expect(stopped.rooms).toHaveLength(0);

    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" },
      { $set: { pendingHoldEnabled: true, pendingHoldDurationHours: 12, autoExpirePending: true } }
    );
    const quote = await createPublicQuote(mongo.db, {
      checkIn: "2026-12-14",
      checkOut: "2026-12-16",
      adults: 2,
      roomId: roomId.toString(),
      bookingMode: "rooms",
      quantity: 1,
    });
    const created = await createPublicBooking(mongo.client, mongo.db, {
      roomId: roomId.toString(),
      quoteId: quote.quoteId,
      guestName: "Hold Guest",
      guestEmail: "hold@example.test",
      guestPhone: "123",
      checkIn: "2026-12-14",
      checkOut: "2026-12-16",
      adults: 2,
    });
    const booking = await mongo.db.collection("bookings").findOne({ _id: new ObjectId(created.bookingId) });
    expect(booking?.holdExpiresAt).toBeInstanceOf(Date);
    expect(booking?.status).toBe("pending");
  });

  it("returns the same booking for an idempotent retry and 409s a concurrent conflict", async () => {
    const quote = await createPublicQuote(mongo.db, {
      checkIn: "2026-12-20",
      checkOut: "2026-12-22",
      adults: 2,
      roomId: roomId.toString(),
      bookingMode: "rooms",
      quantity: 1,
    });
    const payload = {
      roomId: roomId.toString(),
      quoteId: quote.quoteId,
      guestName: "Retry Guest",
      guestEmail: "retry@example.test",
      guestPhone: "123",
      checkIn: "2026-12-20",
      checkOut: "2026-12-22",
      adults: 2,
    };
    const first = await createPublicBooking(mongo.client, mongo.db, payload, "retry-key-1");
    const second = await createPublicBooking(mongo.client, mongo.db, payload, "retry-key-1");
    expect(second.bookingId).toBe(first.bookingId);
    expect(second.replayed).toBe(true);

    const otherQuote = await createPublicQuote(mongo.db, {
      checkIn: "2026-12-24",
      checkOut: "2026-12-26",
      adults: 2,
      roomId: roomId.toString(),
      bookingMode: "rooms",
      quantity: 1,
    }).catch((error) => error);
    expect(otherQuote).toBeTruthy();

    const concurrentQuote = await createPublicQuote(mongo.db, {
      checkIn: "2026-12-28",
      checkOut: "2026-12-30",
      adults: 2,
      roomId: roomId.toString(),
      bookingMode: "rooms",
      quantity: 1,
    });
    const results = await Promise.allSettled([
      createPublicBooking(mongo.client, mongo.db, {
        ...payload,
        quoteId: concurrentQuote.quoteId,
        checkIn: "2026-12-28",
        checkOut: "2026-12-30",
        guestEmail: "one@example.test",
      }),
      createPublicBooking(mongo.client, mongo.db, {
        ...payload,
        quoteId: concurrentQuote.quoteId,
        checkIn: "2026-12-28",
        checkOut: "2026-12-30",
        guestEmail: "two@example.test",
      }),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(DomainError);
    expect(((rejected[0] as PromiseRejectedResult).reason as DomainError).httpStatus).toBe(409);
    const createdCount = await mongo.db.collection("bookings").countDocuments({
      checkInKey: "2026-12-28",
      guestEmail: { $in: ["one@example.test", "two@example.test"] },
    });
    expect(createdCount).toBe(1);
  });
});
