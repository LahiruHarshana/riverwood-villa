import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { createManualBooking } from "@/lib/services/manual-booking";
import { createRoomUnit } from "@/lib/services/room-units";
import { upsertVillaConfiguration } from "@/lib/services/villa-inventory";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

const actor = { uid: "manual-v2-tester" };

describe("isolated V2 manual booking", () => {
  let mongo: TestMongo;
  let roomTypeId: ObjectId;
  let unitA: string;
  let unitB: string;
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "true";
    mongo = await createTestMongo("manual-v2");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" },
      { $set: { multiRoomEnabled: true, entireVillaEnabled: true, taxPercent: null, serviceChargePercent: null } }
    );
    roomTypeId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertOne({
      _id: roomTypeId,
      name: "Deluxe Double Room",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 2,
      isAvailable: true,
      status: "active",
    });
    const a = await createRoomUnit(mongo.db, {
      roomTypeId: roomTypeId.toString(),
      roomNumber: "V2-1",
      operationalStatus: "in_service",
    });
    const b = await createRoomUnit(mongo.db, {
      roomTypeId: roomTypeId.toString(),
      roomNumber: "V2-2",
      operationalStatus: "in_service",
    });
    unitA = a._id.toString();
    unitB = b._id.toString();
    await upsertVillaConfiguration(mongo.db, {
      name: "Entire Villa",
      enabled: true,
      includedUnitIds: [unitA, unitB],
      excludedUnitIds: [],
      mappingApproved: true,
      maxGuests: 4,
    });
    await mongo.db.collection(COLLECTION_NAMES.villaConfigurations).updateOne(
      {},
      { $set: { basePriceMinor: 40000, currency: "USD" } }
    );
  }, 120000);

  afterAll(async () => {
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("creates a multi-room reservation on inventory nights only", async () => {
    const created = await createManualBooking(
      mongo.client,
      mongo.db,
      {
        source: "booking_com",
        externalReference: "BDC-100",
        guestName: "Multi Room Guest",
        guestEmail: "multi@example.test",
        guestPhone: "+94770000222",
        checkIn: "2026-11-20",
        checkOut: "2026-11-22",
        adults: 2,
        children: 0,
        bookingMode: "rooms",
        items: [{ roomTypeId: roomTypeId.toString(), quantity: 2 }],
        paymentMethod: "bank_transfer",
        priceDecision: "use_quoted_price",
        confirm: true,
        idempotencyKey: "manual-v2-multi-01",
      },
      actor
    );
    expect(created.reservation.source).toBe("booking_com");
    expect(created.reservation.historicalTotal).toBe(400);
    const nights = await mongo.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
      reservationId: new ObjectId(created.reservation.id),
      active: true,
    });
    expect(nights).toBe(4);
    const blocks = await mongo.db.collection("roomBlocks").countDocuments({ bookingId: created.reservation.id });
    expect(blocks).toBe(0);
  });

  it("creates an entire-villa reservation and rejects a later overlapping villa stay", async () => {
    const created = await createManualBooking(
      mongo.client,
      mongo.db,
      {
        source: "travel_agent",
        guestName: "Villa Guest",
        guestEmail: "villa@example.test",
        guestPhone: "+94770000333",
        checkIn: "2026-12-01",
        checkOut: "2026-12-03",
        adults: 2,
        children: 0,
        bookingMode: "entire_villa",
        items: [],
        paymentMethod: "pay_at_property",
        priceDecision: "use_quoted_price",
        confirm: true,
        idempotencyKey: "manual-v2-villa-01",
      },
      actor
    );
    expect(created.reservation.historicalTotal).toBe(800);
    await expect(
      createManualBooking(
        mongo.client,
        mongo.db,
        {
          source: "telephone",
          guestName: "Second Villa Guest",
          guestEmail: "villa2@example.test",
          guestPhone: "+94770000334",
          checkIn: "2026-12-01",
          checkOut: "2026-12-03",
          adults: 2,
          children: 0,
          bookingMode: "entire_villa",
          items: [],
          paymentMethod: "pay_at_property",
          priceDecision: "use_quoted_price",
          confirm: true,
          idempotencyKey: "manual-v2-villa-02",
        },
        actor
      )
    ).rejects.toMatchObject({ code: "INVENTORY_CONFLICT" });
  });
});
