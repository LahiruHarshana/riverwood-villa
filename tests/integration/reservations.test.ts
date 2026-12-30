import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import {
  appendReservationNote,
  applyReservationModification,
  getReservationDetail,
  listReservations,
  previewReservationModification,
  transitionReservation,
  updateReservationGuest,
} from "@/lib/services/reservations";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

const actor = { uid: "reservation-tester" };

describe("reservation management", () => {
  let mongo: TestMongo;
  let roomId: ObjectId;
  let otherRoomId: ObjectId;
  let bookingId: ObjectId;
  let conflictId: ObjectId;

  beforeAll(async () => {
    mongo = await createTestMongo("reservations");
    await initializeBookingSettings(mongo.db);
    roomId = new ObjectId();
    otherRoomId = new ObjectId();
    bookingId = new ObjectId();
    conflictId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertMany([
      { _id: roomId, name: "Deluxe Double Room", pricePerNight: 100, currency: "USD" },
      { _id: otherRoomId, name: "Family Room", pricePerNight: 140, currency: "USD" },
    ]);
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertMany([
      {
        _id: bookingId,
        bookingReference: "RW-TEST-100",
        roomId: roomId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Amaya Perera",
        guestEmail: "amaya@example.test",
        guestPhone: "+94770000001",
        checkIn: new Date("2026-08-10T00:00:00.000Z"),
        checkOut: new Date("2026-08-13T00:00:00.000Z"),
        guests: 2,
        status: "pending",
        total: 300,
        currency: "USD",
        pricingSnapshot: { total: 300, currency: "USD", immutable: true },
        version: 0,
        createdAt: new Date("2026-08-01T00:00:00.000Z"),
      },
      {
        _id: conflictId,
        bookingReference: "RW-TEST-200",
        roomId: roomId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Conflict Guest",
        guestEmail: "conflict@example.test",
        guestPhone: "+94770000002",
        checkIn: new Date("2026-08-14T00:00:00.000Z"),
        checkOut: new Date("2026-08-16T00:00:00.000Z"),
        guests: 2,
        status: "confirmed",
        total: 200,
        currency: "USD",
        version: 0,
        createdAt: new Date("2026-08-02T00:00:00.000Z"),
      },
    ]);
    await mongo.db.collection("roomBlocks").insertMany([
      ...["2026-08-10", "2026-08-11", "2026-08-12"].map((dateKey) => ({
        roomId: roomId.toString(),
        bookingId: bookingId.toString(),
        dateKey,
        active: true,
        status: "pending",
      })),
      ...["2026-08-14", "2026-08-15"].map((dateKey) => ({
        roomId: roomId.toString(),
        bookingId: conflictId.toString(),
        dateKey,
        active: true,
        status: "confirmed",
      })),
    ]);
    await mongo.db.collection("roomBlocks").createIndex(
      { roomId: 1, dateKey: 1 },
      { unique: true, partialFilterExpression: { active: true } }
    );
  });

  afterAll(async () => {
    await mongo.stop();
  });

  it("lists, searches and paginates reservations", async () => {
    const listed = await listReservations(mongo.db, new URLSearchParams("q=RW-TEST-100&page=1&pageSize=10"), { paginate: true });
    expect(listed.total).toBe(1);
    expect(listed.reservations[0].guestName).toBe("Amaya Perera");
    expect(listed.reservations[0].paymentStatusLabel).toBe("Not recorded");
  });

  it("loads a legacy reservation with a synthetic item and immutable price", async () => {
    const detail = await getReservationDetail(mongo.db, bookingId.toString());
    expect(detail.reservation.legacyCompatible).toBe(true);
    expect(detail.reservation.items[0].synthetic).toBe(true);
    expect(detail.reservation.historicalTotal).toBe(300);
    expect(detail.reservation.paymentStatusLabel).toBe("Not recorded");
  });

  it("confirms a website booking that has no stored version field", async () => {
    const unversionedId = new ObjectId();
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertOne({
      _id: unversionedId,
      bookingReference: "RW-TEST-NOVERSION",
      roomId: roomId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "Legacy Guest",
      guestEmail: "legacy@example.test",
      guestPhone: "+94770000003",
      checkIn: new Date("2026-08-20T00:00:00.000Z"),
      checkOut: new Date("2026-08-22T00:00:00.000Z"),
      guests: 2,
      status: "pending",
      total: 200,
      currency: "USD",
      createdAt: new Date("2026-08-03T00:00:00.000Z"),
    });

    const detail = await transitionReservation(
      mongo.client,
      mongo.db,
      unversionedId.toString(),
      { status: "confirmed", expectedVersion: 0, idempotencyKey: "confirm-unversioned-01" },
      actor
    );
    expect(detail.reservation.status).toBe("confirmed");
    expect(detail.reservation.version).toBe(1);
  });

  it("confirms a pending reservation and records an event", async () => {
    const detail = await transitionReservation(
      mongo.client,
      mongo.db,
      bookingId.toString(),
      { status: "confirmed", expectedVersion: 0, idempotencyKey: "confirm-once-01" },
      actor
    );
    expect(detail.reservation.status).toBe("confirmed");
    const events = await mongo.db.collection(COLLECTION_NAMES.reservationEvents).find({ bookingId }).toArray();
    expect(events.some((event) => event.type === "status_change")).toBe(true);
  });

  it("replays an idempotent status retry without a duplicate event", async () => {
    const before = await mongo.db.collection(COLLECTION_NAMES.reservationEvents).countDocuments({ bookingId, type: "status_change" });
    await transitionReservation(
      mongo.client,
      mongo.db,
      bookingId.toString(),
      { status: "confirmed", expectedVersion: 0, idempotencyKey: "confirm-once-01" },
      actor
    );
    const after = await mongo.db.collection(COLLECTION_NAMES.reservationEvents).countDocuments({ bookingId, type: "status_change" });
    expect(after).toBe(before);
  });

  it("rejects an invalid transition", async () => {
    await expect(
      transitionReservation(mongo.client, mongo.db, bookingId.toString(), { status: "checked_out", confirm: true }, actor)
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });

  it("rejects a stale guest edit", async () => {
    await expect(
      updateReservationGuest(
        mongo.db,
        bookingId.toString(),
        {
          guestName: "Amaya Perera",
          guestEmail: "amaya@example.test",
          guestPhone: "+94770000001",
          expectedVersion: 0,
        },
        actor
      )
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
  });

  it("updates guest details and appends an internal note", async () => {
    const current = await getReservationDetail(mongo.db, bookingId.toString());
    await updateReservationGuest(
      mongo.db,
      bookingId.toString(),
      {
        guestName: "Amaya Perera",
        guestEmail: "amaya.updated@example.test",
        guestPhone: "+94770000001",
        expectedVersion: current.reservation.version,
      },
      actor
    );
    const noted = await getReservationDetail(mongo.db, bookingId.toString());
    await appendReservationNote(
      mongo.db,
      bookingId.toString(),
      { note: "Late arrival requested.", expectedVersion: noted.reservation.version },
      actor
    );
    const detail = await getReservationDetail(mongo.db, bookingId.toString());
    expect(detail.reservation.guest.email).toBe("amaya.updated@example.test");
    expect(detail.reservation.internalNotes).toContain("Late arrival requested.");
  });

  it("modifies dates, preserves the historical total and keeps overlapping nights", async () => {
    const current = await getReservationDetail(mongo.db, bookingId.toString());
    const preview = await previewReservationModification(mongo.db, bookingId.toString(), {
      checkIn: "2026-08-11",
      checkOut: "2026-08-14",
    });
    expect(preview.historicalTotalUnchanged).toBe(true);
    const detail = await applyReservationModification(
      mongo.client,
      mongo.db,
      bookingId.toString(),
      {
        checkIn: "2026-08-11",
        checkOut: "2026-08-14",
        priceDecision: "keep_original_snapshot",
        expectedVersion: current.reservation.version,
        confirm: true,
        idempotencyKey: "modify-dates-01",
      },
      actor
    );
    expect(detail.reservation.historicalTotal).toBe(300);
    expect(detail.reservation.checkIn?.slice(0, 10)).toBe("2026-08-11");
    const stored = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ _id: bookingId });
    expect(stored?.total).toBe(300);
    expect(stored?.pricingSnapshot).toEqual({ total: 300, currency: "USD", immutable: true });
  });

  it("rolls back a conflicting date modification", async () => {
    const current = await getReservationDetail(mongo.db, bookingId.toString());
    await expect(
      applyReservationModification(
        mongo.client,
        mongo.db,
        bookingId.toString(),
        {
          checkIn: "2026-08-14",
          checkOut: "2026-08-16",
          priceDecision: "keep_original_snapshot",
          expectedVersion: current.reservation.version,
          confirm: true,
          idempotencyKey: "modify-conflict-01",
        },
        actor
      )
    ).rejects.toBeInstanceOf(DomainError);
    const stored = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ _id: bookingId });
    expect(stored?.checkIn).toEqual(new Date("2026-08-11T00:00:00.000Z"));
    expect(stored?.total).toBe(300);
  });

  it("rejects assignment while Inventory V2 is disabled", async () => {
    const { assignReservationUnits } = await import("@/lib/services/reservations");
    await expect(
      assignReservationUnits(
        mongo.client,
        mongo.db,
        bookingId.toString(),
        {
          itemId: "legacy",
          unitIds: [new ObjectId().toString()],
          expectedVersion: 1,
          confirm: true,
          idempotencyKey: "assign-disabled-01",
        },
        actor
      )
    ).rejects.toMatchObject({ code: "FEATURE_DISABLED" });
  });
});
