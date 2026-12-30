import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { loadReservationTimeline } from "@/lib/services/reservation-timeline";
import { applyReservationModification, previewReservationModification } from "@/lib/services/reservations";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

describe("legacy reservation timeline", () => {
  let mongo: TestMongo;
  let deluxeId: ObjectId;
  let familyId: ObjectId;
  let pendingId: ObjectId;
  let confirmedId: ObjectId;
  let conflictId: ObjectId;
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "false";
    mongo = await createTestMongo("timeline-legacy");
    await initializeBookingSettings(mongo.db);
    deluxeId = new ObjectId();
    familyId = new ObjectId();
    pendingId = new ObjectId();
    confirmedId = new ObjectId();
    conflictId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertMany([
      { _id: deluxeId, name: "Deluxe Double Room", pricePerNight: 100, currency: "USD", maxGuests: 4, isAvailable: true, status: "active" },
      { _id: familyId, name: "Family Room", pricePerNight: 140, currency: "USD", maxGuests: 4, isAvailable: true, status: "active" },
    ]);
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertMany([
      {
        _id: pendingId,
        bookingReference: "RW-TL-PENDING",
        roomId: deluxeId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Pending Guest",
        guestEmail: "pending@example.test",
        checkIn: new Date("2026-11-10T00:00:00.000Z"),
        checkOut: new Date("2026-11-13T00:00:00.000Z"),
        status: "pending",
        total: 300,
        version: 0,
      },
      {
        _id: confirmedId,
        bookingReference: "RW-TL-CONF",
        roomId: deluxeId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Confirmed Guest",
        guestEmail: "confirmed@example.test",
        checkIn: new Date("2026-11-16T00:00:00.000Z"),
        checkOut: new Date("2026-11-18T00:00:00.000Z"),
        status: "confirmed",
        total: 200,
        version: 0,
      },
      {
        _id: conflictId,
        bookingReference: "RW-TL-CONFLICT",
        roomId: deluxeId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Conflict Guest",
        guestEmail: "conflict@example.test",
        checkIn: new Date("2026-11-14T00:00:00.000Z"),
        checkOut: new Date("2026-11-16T00:00:00.000Z"),
        status: "confirmed",
        total: 200,
        version: 0,
      },
    ]);
    await mongo.db.collection("roomBlocks").insertMany([
      ...["2026-11-10", "2026-11-11", "2026-11-12"].map((dateKey) => ({
        roomId: deluxeId.toString(),
        bookingId: pendingId.toString(),
        dateKey,
        active: true,
      })),
      ...["2026-11-16", "2026-11-17"].map((dateKey) => ({
        roomId: deluxeId.toString(),
        bookingId: confirmedId.toString(),
        dateKey,
        active: true,
      })),
      ...["2026-11-14", "2026-11-15"].map((dateKey) => ({
        roomId: deluxeId.toString(),
        bookingId: conflictId.toString(),
        dateKey,
        active: true,
      })),
      { roomId: familyId.toString(), dateKey: "2026-11-12", active: true, reason: "Owner hold" },
    ]);
    await mongo.db.collection("roomBlocks").createIndex(
      { roomId: 1, dateKey: 1 },
      { unique: true, partialFilterExpression: { active: true } }
    );
  });

  afterAll(async () => {
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("returns only the requested range and labels legacy rows without unit assignment", async () => {
    const calendar = await loadReservationTimeline(mongo.db, { startDate: "2026-11-10", view: "week" });
    expect(calendar.inventoryAuthority).toBe("roomBlocks");
    expect(calendar.dates).toHaveLength(7);
    expect(calendar.dates).not.toContain("2026-11-17");
    const deluxe = calendar.rows.find((row) => row.kind === "legacy_room_type" && row.roomTypeId === deluxeId.toString());
    expect(deluxe?.label).toContain("Physical unit not assigned");
    expect(deluxe?.bars.some((bar) => bar.reference === "RW-TL-PENDING" && bar.displayState === "pending_hold")).toBe(true);
    expect(deluxe?.bars.find((bar) => bar.reference === "RW-TL-PENDING")?.span).toBe(3);
    expect(deluxe?.bars.find((bar) => bar.reference === "RW-TL-PENDING")?.checkOut).toBe("2026-11-13");
    const family = calendar.rows.find((row) => row.kind === "legacy_room_type" && row.roomTypeId === familyId.toString());
    expect(family?.bars.some((bar) => bar.kind === "block")).toBe(true);
  });

  it("shows a villa band when an entire-villa booking overlaps the range", async () => {
    const villaId = new ObjectId();
    await mongo.db.collection(COLLECTION_NAMES.villaConfigurations).insertOne({
      name: "Entire Villa",
      publicDisplayName: "Entire Villa",
      enabled: true,
      includedUnitIds: [],
      excludedUnitIds: [],
      mappingApproved: false,
      configurationVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertOne({
      _id: villaId,
      bookingReference: "RW-TL-VILLA",
      guestName: "Villa Guest",
      checkIn: new Date("2026-11-21T00:00:00.000Z"),
      checkOut: new Date("2026-11-23T00:00:00.000Z"),
      status: "confirmed",
      bookingMode: "entire_villa",
      version: 0,
    });
    const calendar = await loadReservationTimeline(mongo.db, { startDate: "2026-11-16", view: "week" });
    const villa = calendar.rows.find((row) => row.kind === "villa_band");
    expect(villa?.bars.some((bar) => bar.reference === "RW-TL-VILLA")).toBe(true);
  });

  it("rolls back a conflicting date change and keeps the original stay", async () => {
    await expect(
      previewReservationModification(mongo.db, pendingId.toString(), { checkIn: "2026-11-14", checkOut: "2026-11-16" })
    ).rejects.toMatchObject({ code: "INVENTORY_CONFLICT" });
    await expect(
      applyReservationModification(
        mongo.client,
        mongo.db,
        pendingId.toString(),
        {
          checkIn: "2026-11-14",
          checkOut: "2026-11-16",
          priceDecision: "keep_original_snapshot",
          expectedVersion: 0,
          idempotencyKey: "timeline-conflict-01",
          confirm: true,
        },
        { uid: "timeline-tester" }
      )
    ).rejects.toMatchObject({ code: "INVENTORY_CONFLICT" });
    const booking = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ _id: pendingId });
    expect(booking?.checkIn).toEqual(new Date("2026-11-10T00:00:00.000Z"));
    const blocks = await mongo.db.collection("roomBlocks").countDocuments({ bookingId: pendingId.toString(), active: true });
    expect(blocks).toBe(3);
  });
});
