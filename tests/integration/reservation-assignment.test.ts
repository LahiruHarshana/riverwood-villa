import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { allocateMultipleRooms } from "@/lib/services/inventory-allocation";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { assignReservationUnits, listEligibleUnits } from "@/lib/services/reservations";
import { createRoomUnit } from "@/lib/services/room-units";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

const actor = { uid: "assignment-tester" };

describe("reservation physical assignment", () => {
  let mongo: TestMongo;
  let roomTypeId: ObjectId;
  let unitA: string;
  let unitB: string;
  let reservationA: ObjectId;
  let reservationB: ObjectId;
  let itemA: ObjectId;
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "true";
    mongo = await createTestMongo("assignment");
    await initializeBookingSettings(mongo.db);
    roomTypeId = new ObjectId();
    reservationA = new ObjectId();
    reservationB = new ObjectId();
    itemA = new ObjectId();
    const itemB = new ObjectId();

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
      roomNumber: "R1",
      operationalStatus: "in_service",
    });
    const b = await createRoomUnit(mongo.db, {
      roomTypeId: roomTypeId.toString(),
      roomNumber: "R2",
      operationalStatus: "in_service",
    });
    unitA = a._id.toString();
    unitB = b._id.toString();

    await mongo.db.collection(COLLECTION_NAMES.bookings).insertMany([
      {
        _id: reservationA,
        bookingReference: "RW-ASSIGN-A",
        roomId: roomTypeId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Assign Guest A",
        guestEmail: "assign.a@example.test",
        guestPhone: "+94770000011",
        checkIn: new Date("2026-10-01T00:00:00.000Z"),
        checkOut: new Date("2026-10-03T00:00:00.000Z"),
        guests: 2,
        status: "confirmed",
        total: 200,
        currency: "USD",
        version: 0,
        createdAt: new Date(),
      },
      {
        _id: reservationB,
        bookingReference: "RW-ASSIGN-B",
        roomId: roomTypeId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Assign Guest B",
        guestEmail: "assign.b@example.test",
        guestPhone: "+94770000012",
        checkIn: new Date("2026-10-01T00:00:00.000Z"),
        checkOut: new Date("2026-10-03T00:00:00.000Z"),
        guests: 2,
        status: "confirmed",
        total: 200,
        currency: "USD",
        version: 0,
        createdAt: new Date(),
      },
    ]);

    await mongo.db.collection(COLLECTION_NAMES.reservationItems).insertMany([
      {
        _id: itemA,
        bookingId: reservationA,
        roomTypeId,
        roomTypeName: "Deluxe Double Room",
        quantity: 1,
        assignedUnitIds: [new ObjectId(unitA)],
        status: "active",
      },
      {
        _id: itemB,
        bookingId: reservationB,
        roomTypeId,
        roomTypeName: "Deluxe Double Room",
        quantity: 1,
        assignedUnitIds: [new ObjectId(unitB)],
        status: "active",
      },
    ]);

    await allocateMultipleRooms(mongo.client, mongo.db, {
      reservationId: reservationA.toString(),
      checkInKey: "2026-10-01",
      checkOutKey: "2026-10-03",
      lines: [{ roomTypeId: roomTypeId.toString(), quantity: 1, preferredUnitIds: [unitA] }],
      allocationType: "reservation",
      status: "confirmed",
    });
    await allocateMultipleRooms(mongo.client, mongo.db, {
      reservationId: reservationB.toString(),
      checkInKey: "2026-10-01",
      checkOutKey: "2026-10-03",
      lines: [{ roomTypeId: roomTypeId.toString(), quantity: 1, preferredUnitIds: [unitB] }],
      allocationType: "reservation",
      status: "confirmed",
    });
  }, 120000);

  afterAll(async () => {
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("lists only units free for the complete stay", async () => {
    const eligible = await listEligibleUnits(mongo.db, reservationA.toString(), itemA.toString());
    expect(eligible.units.map((unit) => unit.id)).toEqual([unitA]);
  });

  it("rejects a conflicting physical assignment and keeps the original unit", async () => {
    await expect(
      assignReservationUnits(
        mongo.client,
        mongo.db,
        reservationA.toString(),
        {
          itemId: itemA.toString(),
          unitIds: [unitB],
          expectedVersion: 0,
          confirm: true,
          idempotencyKey: "assign-conflict-01",
        },
        actor
      )
    ).rejects.toBeInstanceOf(DomainError);

    const item = await mongo.db.collection(COLLECTION_NAMES.reservationItems).findOne({ _id: itemA });
    expect((item?.assignedUnitIds || []).map((id: ObjectId) => String(id))).toEqual([unitA]);
  });
});
