import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import {
  combinedSelectionCapacity,
  recommendRoomCombinations,
  roomsNeededForGuests,
} from "@/lib/domain/public-booking/multi-room";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { createPublicBooking, createPublicQuote, searchPublicAvailability } from "@/lib/services/public-booking";
import { createRoomUnit } from "@/lib/services/room-units";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

describe("multi-room public booking", () => {
  it("recommends two double rooms for a party of four", () => {
    expect(roomsNeededForGuests(2, 4)).toBe(2);
    const offers = [
      { id: "deluxe", name: "Deluxe Room", maxGuests: 2, availableUnitCount: 3, pricePerNight: 120 },
      { id: "standard", name: "Standard Double Room", maxGuests: 2, availableUnitCount: 2, pricePerNight: 90 },
    ];
    const combos = recommendRoomCombinations(offers, 4);
    expect(combos.some((combo) => combo.label === "2 × Deluxe Room" && combo.capacity === 4)).toBe(true);
    expect(combos.some((combo) => combo.label.includes("Deluxe Room") && combo.label.includes("Standard Double Room"))).toBe(true);
    expect(combinedSelectionCapacity([{ roomTypeId: "deluxe", quantity: 2 }], offers)).toBe(4);
  });
});

describe("multi-room inventory search and booking", () => {
  let mongo: TestMongo;
  let deluxeId: ObjectId;
  let standardId: ObjectId;
  const previousV2 = process.env.INVENTORY_V2;
  const previousGate = process.env.PUBLIC_BOOKING_V2;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "true";
    process.env.PUBLIC_BOOKING_V2 = "false";
    mongo = await createTestMongo("multi-room");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" },
      { $set: { multiRoomEnabled: true, entireVillaEnabled: false } }
    );
    deluxeId = new ObjectId();
    standardId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertMany([
      {
        _id: deluxeId,
        name: "Deluxe Room",
        slug: "deluxe-room",
        pricePerNight: 120,
        currency: "USD",
        maxGuests: 2,
        isAvailable: true,
        status: "active",
        lifecycleStatus: "published",
      },
      {
        _id: standardId,
        name: "Standard Double Room",
        slug: "standard-double-room",
        pricePerNight: 90,
        currency: "USD",
        maxGuests: 2,
        isAvailable: true,
        status: "active",
        lifecycleStatus: "published",
      },
    ]);
    await createRoomUnit(mongo.db, { roomTypeId: deluxeId.toString(), roomNumber: "DLX-101", operationalStatus: "in_service" });
    await createRoomUnit(mongo.db, { roomTypeId: deluxeId.toString(), roomNumber: "DLX-102", operationalStatus: "in_service" });
    await createRoomUnit(mongo.db, { roomTypeId: standardId.toString(), roomNumber: "STD-201", operationalStatus: "in_service" });
    await mongo.db.collection(COLLECTION_NAMES.idempotencyKeys).createIndex({ key: 1 }, { unique: true });
  }, 120000);

  afterAll(async () => {
    process.env.INVENTORY_V2 = previousV2;
    process.env.PUBLIC_BOOKING_V2 = previousGate;
    await mongo.stop();
  });

  it("returns available room types for 4 guests when each room holds 2", async () => {
    const availability = await searchPublicAvailability(mongo.db, {
      checkIn: "2027-03-10",
      checkOut: "2027-03-12",
      guests: 4,
    });
    expect(availability.rooms.length).toBeGreaterThan(0);
    const deluxe = availability.rooms.find((room) => room.id === deluxeId.toString());
    expect(deluxe?.availableUnitCount).toBeGreaterThanOrEqual(2);
    expect(deluxe?.maxGuestsPerRoom).toBe(2);
    expect(availability.recommendedCombinations?.some((combo) => combo.capacity >= 4)).toBe(true);
  });

  it("quotes and books two rooms in one reservation", async () => {
    const quote = await createPublicQuote(mongo.db, {
      checkIn: "2027-03-10",
      checkOut: "2027-03-12",
      guests: 4,
      bookingMode: "rooms",
      quantity: 2,
      items: [{ roomTypeId: deluxeId.toString(), quantity: 2 }],
    });
    expect(quote.total).toBe(480);
    expect(quote.items).toEqual([{ roomTypeId: deluxeId.toString(), quantity: 2 }]);

    const booking = await createPublicBooking(mongo.client, mongo.db, {
      quoteId: quote.quoteId,
      bookingMode: "rooms",
      items: [{ roomTypeId: deluxeId.toString(), quantity: 2 }],
      guestName: "Group Guest",
      guestEmail: "group@example.test",
      guestPhone: "123",
      checkIn: "2027-03-10",
      checkOut: "2027-03-12",
      guests: 4,
    });
    expect(booking.status).toBe("pending");
    expect(await mongo.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({ reservationId: new ObjectId(booking.bookingId), active: true })).toBe(4);
    expect(await mongo.db.collection(COLLECTION_NAMES.reservationItems).countDocuments({ bookingId: new ObjectId(booking.bookingId) })).toBe(1);
  });

  it("keeps a single-room booking working", async () => {
    const quote = await createPublicQuote(mongo.db, {
      checkIn: "2027-04-01",
      checkOut: "2027-04-03",
      guests: 2,
      roomId: standardId.toString(),
      bookingMode: "rooms",
      quantity: 1,
    });
    const booking = await createPublicBooking(mongo.client, mongo.db, {
      roomId: standardId.toString(),
      quoteId: quote.quoteId,
      guestName: "Solo Guest",
      guestEmail: "solo@example.test",
      guestPhone: "123",
      checkIn: "2027-04-01",
      checkOut: "2027-04-03",
      guests: 2,
    });
    expect(booking.status).toBe("pending");
  });

  it("rejects a booking when selected capacity is below the guest count", async () => {
    await expect(
      createPublicQuote(mongo.db, {
        checkIn: "2027-05-01",
        checkOut: "2027-05-03",
        guests: 4,
        roomId: deluxeId.toString(),
        bookingMode: "rooms",
        quantity: 1,
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("rejects a booking when only one unit is free and two are requested", async () => {
    await createPublicBooking(mongo.client, mongo.db, {
      roomId: deluxeId.toString(),
      guestName: "Hold Guest",
      guestEmail: "hold@example.test",
      guestPhone: "123",
      checkIn: "2027-06-01",
      checkOut: "2027-06-03",
      guests: 2,
    });
    await expect(
      createPublicBooking(mongo.client, mongo.db, {
        bookingMode: "rooms",
        items: [{ roomTypeId: deluxeId.toString(), quantity: 2 }],
        guestName: "Need Two",
        guestEmail: "need-two@example.test",
        guestPhone: "123",
        checkIn: "2027-06-01",
        checkOut: "2027-06-03",
        guests: 4,
      })
    ).rejects.toMatchObject({ httpStatus: 409 });
  });
});
