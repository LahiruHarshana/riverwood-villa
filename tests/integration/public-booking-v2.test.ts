import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { createPublicBooking, searchPublicAvailability } from "@/lib/services/public-booking";
import { createRoomUnit } from "@/lib/services/room-units";
import { upsertVillaConfiguration } from "@/lib/services/villa-inventory";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

describe("isolated V2 public booking competition", () => {
  let mongo: TestMongo;
  let roomTypeId: ObjectId;
  const previousGate = process.env.PUBLIC_BOOKING_V2;
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.PUBLIC_BOOKING_V2 = "true";
    process.env.INVENTORY_V2 = "true";
    mongo = await createTestMongo("public-v2");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" },
      { $set: { multiRoomEnabled: true, entireVillaEnabled: true } }
    );
    roomTypeId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertOne({
      _id: roomTypeId,
      name: "Deluxe Double Room",
      slug: "deluxe-double-room",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 2,
      isAvailable: true,
      status: "active",
    });
    const a = await createRoomUnit(mongo.db, {
      roomTypeId: roomTypeId.toString(),
      roomNumber: "P13-1",
      operationalStatus: "in_service",
    });
    const b = await createRoomUnit(mongo.db, {
      roomTypeId: roomTypeId.toString(),
      roomNumber: "P13-2",
      operationalStatus: "in_service",
    });
    await upsertVillaConfiguration(mongo.db, {
      name: "Entire Villa",
      enabled: true,
      includedUnitIds: [a._id.toString(), b._id.toString()],
      excludedUnitIds: [],
      mappingApproved: true,
      maxGuests: 4,
    });
    await mongo.db.collection(COLLECTION_NAMES.villaConfigurations).updateOne(
      {},
      { $set: { basePriceMinor: 40000, currency: "USD" } }
    );
    await mongo.db.collection(COLLECTION_NAMES.idempotencyKeys).createIndex({ key: 1 }, { unique: true });
  }, 120000);

  afterAll(async () => {
    process.env.PUBLIC_BOOKING_V2 = previousGate;
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("lets a multi-room stay and an entire-villa stay compete for the same units", async () => {
    const multi = await createPublicBooking(mongo.client, mongo.db, {
      bookingMode: "rooms",
      items: [{ roomTypeId: roomTypeId.toString(), quantity: 2 }],
      guestName: "Multi Guest",
      guestEmail: "multi-v2@example.test",
      guestPhone: "123",
      checkIn: "2027-01-10",
      checkOut: "2027-01-12",
      adults: 2,
    });
    expect(multi.status).toBe("pending");
    expect(await mongo.db.collection("roomBlocks").countDocuments()).toBe(0);
    expect(await mongo.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({ active: true })).toBe(4);

    await expect(
      createPublicBooking(mongo.client, mongo.db, {
        bookingMode: "entire_villa",
        guestName: "Villa Guest",
        guestEmail: "villa-v2@example.test",
        guestPhone: "123",
        checkIn: "2027-01-10",
        checkOut: "2027-01-12",
        adults: 2,
      })
    ).rejects.toMatchObject({ httpStatus: 409 });

    const villa = await createPublicBooking(mongo.client, mongo.db, {
      bookingMode: "entire_villa",
      guestName: "Villa Guest",
      guestEmail: "villa-later@example.test",
      guestPhone: "123",
      checkIn: "2027-01-14",
      checkOut: "2027-01-16",
      adults: 2,
    });
    expect(villa.status).toBe("pending");

    const availability = await searchPublicAvailability(mongo.db, {
      checkIn: "2027-01-14",
      checkOut: "2027-01-16",
      adults: 2,
    });
    expect(availability.inventoryAuthority).toBe("inventoryNights");
    expect(availability.rooms).toHaveLength(0);

    await expect(
      createPublicBooking(mongo.client, mongo.db, {
        bookingMode: "rooms",
        roomId: roomTypeId.toString(),
        guestName: "Room Guest",
        guestEmail: "room-v2@example.test",
        guestPhone: "123",
        checkIn: "2027-01-14",
        checkOut: "2027-01-16",
        adults: 2,
      })
    ).rejects.toMatchObject({ httpStatus: 409 });
  });
});
