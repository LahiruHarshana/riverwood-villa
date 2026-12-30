import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { enumerateNightKeys } from "@/lib/services/stay-dates";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { convertMoney, majorToMinor, money } from "@/lib/domain/money/money";
import {
  allocateEntireVilla,
  allocateMultipleRooms,
  expirePendingHolds,
  releaseReservationInventory,
} from "@/lib/services/inventory-allocation";
import { createRoomUnit } from "@/lib/services/room-units";
import { upsertVillaConfiguration } from "@/lib/services/villa-inventory";
import { createManualBooking } from "@/lib/services/manual-booking";
import { getPaymentLedger, recordReservationPayment, reverseReservationPayment } from "@/lib/services/payments";
import {
  appendReservationNote,
  applyReservationModification,
  getReservationDetail,
  transitionReservation,
  updateReservationGuest,
} from "@/lib/services/reservations";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

const actor = { uid: "phase15-tester" };

describe("Phase 15 configuration A legacy inventory", () => {
  let mongo: TestMongo;
  let roomId: ObjectId;
  let bookingId: ObjectId;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "false";
    process.env.PUBLIC_BOOKING_V2 = "false";
    mongo = await createTestMongo("phase15-a");
    await initializeBookingSettings(mongo.db);
    roomId = new ObjectId();
    bookingId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertOne({
      _id: roomId,
      name: "Legacy Deluxe",
      pricePerNight: 100,
      currency: "USD",
    });
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertOne({
      _id: bookingId,
      roomId: roomId.toString(),
      roomName: "Legacy Deluxe",
      guestName: "Legacy Guest",
      checkIn: new Date("2027-02-10T00:00:00.000Z"),
      checkOut: new Date("2027-02-13T00:00:00.000Z"),
      status: "confirmed",
      total: 300,
      currency: "USD",
      pricingSnapshot: { total: 300, currency: "USD", immutable: true },
      createdAt: new Date(),
    });
    const nights = enumerateNightKeys(new Date("2027-02-10T00:00:00.000Z"), new Date("2027-02-13T00:00:00.000Z"));
    expect(nights).toEqual(["2027-02-10", "2027-02-11", "2027-02-12"]);
    await mongo.db.collection("roomBlocks").insertMany(
      nights.map((dateKey) => ({
        roomId: roomId.toString(),
        bookingId: bookingId.toString(),
        dateKey,
        active: true,
        status: "confirmed",
      }))
    );
  });

  afterAll(async () => {
    await mongo.stop();
  });

  it("keeps checkout-exclusive legacy blocks unique and historical totals immutable", async () => {
    const blocks = await mongo.db.collection("roomBlocks").find({ active: true }).toArray();
    const keys = blocks.map((row) => `${row.roomId}:${row.dateKey}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(blocks.some((row) => row.dateKey === "2027-02-13")).toBe(false);
    const detail = await getReservationDetail(mongo.db, bookingId.toString());
    expect(detail.reservation.historicalTotal).toBe(300);
    expect(detail.reservation.paymentLedger.historicalUnknown).toBe(true);
    const ledger = await getPaymentLedger(mongo.db, bookingId.toString());
    expect(ledger.paidMinor).toBeNull();
  });

  it("rounds currency, requires FX and keeps historical totals after conversion edits", async () => {
    expect(majorToMinor(100.005, "USD")).toBe(10001);
    expect(() => convertMoney(money(10000, "USD"), "LKR", null)).toThrow(/exchange rate/i);
    const converted = convertMoney(money(10000, "USD"), "LKR", {
      from: "USD",
      to: "LKR",
      rate: "300",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(converted.amountMinor).toBe(3000000);
    const detail = await getReservationDetail(mongo.db, bookingId.toString());
    expect(detail.reservation.historicalTotal).toBe(300);
  });
});

describe("Phase 15 configuration C shared inventory", () => {
  let mongo: TestMongo;
  let roomTypeId: ObjectId;
  let unitIds: string[] = [];
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "true";
    mongo = await createTestMongo("phase15-c");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" },
      { $set: { entireVillaEnabled: true, physicalMappingApproved: true, multiRoomEnabled: true } }
    );
    roomTypeId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertOne({
      _id: roomTypeId,
      name: "Mapped Double",
      slug: "mapped-double",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 2,
      isAvailable: true,
      status: "active",
      lifecycleStatus: "published",
    });
    const unitA = await createRoomUnit(mongo.db, {
      roomTypeId: roomTypeId.toString(),
      roomNumber: "C-01",
      operationalStatus: "in_service",
    });
    const unitB = await createRoomUnit(mongo.db, {
      roomTypeId: roomTypeId.toString(),
      roomNumber: "C-02",
      operationalStatus: "in_service",
    });
    unitIds = [unitA._id.toString(), unitB._id.toString()];
    await upsertVillaConfiguration(mongo.db, {
      name: "Phase 15 Villa",
      includedUnitIds: unitIds,
      excludedUnitIds: [],
      enabled: true,
      mappingApproved: true,
    });
  });

  afterAll(async () => {
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("lets only one concurrent last-unit booking succeed", async () => {
    const first = allocateMultipleRooms(mongo.client, mongo.db, {
      reservationId: new ObjectId().toString(),
      checkInKey: "2027-03-01",
      checkOutKey: "2027-03-03",
      lines: [{ roomTypeId: roomTypeId.toString(), quantity: 2 }],
      allocationType: "reservation",
      status: "confirmed",
    });
    const second = allocateMultipleRooms(mongo.client, mongo.db, {
      reservationId: new ObjectId().toString(),
      checkInKey: "2027-03-01",
      checkOutKey: "2027-03-03",
      lines: [{ roomTypeId: roomTypeId.toString(), quantity: 1 }],
      allocationType: "reservation",
      status: "confirmed",
    });
    const results = await Promise.allSettled([first, second]);
    expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(1);
    const nights = await mongo.db.collection(COLLECTION_NAMES.inventoryNights).find({ active: true, dateKey: "2027-03-01" }).toArray();
    const keys = nights.map((row) => `${String(row.unitId)}:${row.dateKey}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("occupies every included unit-night for a villa stay and rejects a competing room stay", async () => {
    const villaId = new ObjectId().toString();
    await allocateEntireVilla(mongo.client, mongo.db, {
      reservationId: villaId,
      checkInKey: "2027-04-01",
      checkOutKey: "2027-04-03",
      allocationType: "reservation",
      status: "confirmed",
    });
    const villaNights = await mongo.db
      .collection(COLLECTION_NAMES.inventoryNights)
      .find({ reservationId: new ObjectId(villaId), active: true })
      .toArray();
    expect(villaNights).toHaveLength(4);
    await expect(
      allocateMultipleRooms(mongo.client, mongo.db, {
        reservationId: new ObjectId().toString(),
        checkInKey: "2027-04-01",
        checkOutKey: "2027-04-03",
        lines: [{ roomTypeId: roomTypeId.toString(), quantity: 1 }],
        allocationType: "reservation",
        status: "confirmed",
      })
    ).rejects.toBeTruthy();
  });

  it("does not leave a partial multi-room allocation after conflict", async () => {
    const heldId = new ObjectId().toString();
    await allocateMultipleRooms(mongo.client, mongo.db, {
      reservationId: heldId,
      checkInKey: "2027-05-01",
      checkOutKey: "2027-05-03",
      lines: [{ roomTypeId: roomTypeId.toString(), quantity: 1 }],
      allocationType: "reservation",
      status: "confirmed",
    });
    await expect(
      allocateMultipleRooms(mongo.client, mongo.db, {
        reservationId: new ObjectId().toString(),
        checkInKey: "2027-05-01",
        checkOutKey: "2027-05-03",
        lines: [{ roomTypeId: roomTypeId.toString(), quantity: 2 }],
        allocationType: "reservation",
        status: "confirmed",
      })
    ).rejects.toBeTruthy();
    const leftover = await mongo.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
      dateKey: { $in: ["2027-05-01", "2027-05-02"] },
      active: true,
    });
    expect(leftover).toBe(2);
    const held = await mongo.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
      reservationId: new ObjectId(heldId),
      active: true,
    });
    expect(held).toBe(2);
  });

  it("releases cancelled allocations and expires pending holds", async () => {
    const cancelledId = new ObjectId().toString();
    await allocateMultipleRooms(mongo.client, mongo.db, {
      reservationId: cancelledId,
      checkInKey: "2027-06-01",
      checkOutKey: "2027-06-03",
      lines: [{ roomTypeId: roomTypeId.toString(), quantity: 1 }],
      allocationType: "reservation",
      status: "confirmed",
    });
    await releaseReservationInventory(mongo.client, mongo.db, cancelledId, "phase15_cancel");
    expect(
      await mongo.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
        reservationId: new ObjectId(cancelledId),
        active: true,
      })
    ).toBe(0);

    const pendingId = new ObjectId().toString();
    await allocateMultipleRooms(mongo.client, mongo.db, {
      reservationId: pendingId,
      checkInKey: "2027-06-10",
      checkOutKey: "2027-06-12",
      lines: [{ roomTypeId: roomTypeId.toString(), quantity: 1 }],
      allocationType: "pending_hold",
      status: "pending",
      holdExpiresAt: new Date("2020-01-01T00:00:00.000Z"),
    });
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertOne({
      _id: new ObjectId(pendingId),
      status: "pending",
      version: 1,
    });
    const expired = await expirePendingHolds(mongo.client, mongo.db, new Date());
    expect(expired.expiredReservationIds).toContain(pendingId);
    expect(
      await mongo.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
        reservationId: new ObjectId(pendingId),
        active: true,
      })
    ).toBe(0);
  });
});

describe("Phase 15 payment ledger reconciliation", () => {
  let mongo: TestMongo;
  let bookingId: ObjectId;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "false";
    process.env.NOTIFICATION_PROVIDER = "fake";
    mongo = await createTestMongo("phase15-pay");
    await initializeBookingSettings(mongo.db);
    bookingId = new ObjectId();
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertOne({
      _id: bookingId,
      bookingReference: "RW-P15-PAY",
      roomName: "Deluxe Double Room",
      guestName: "Pay Guest",
      guestEmail: "pay.guest@example.test",
      checkIn: new Date("2027-05-01T00:00:00.000Z"),
      checkOut: new Date("2027-05-03T00:00:00.000Z"),
      status: "confirmed",
      total: 200,
      currency: "USD",
      pricingSnapshot: { total: 200, currency: "USD", immutable: true },
      version: 0,
      createdAt: new Date(),
    });
  });

  afterAll(async () => {
    await mongo.stop();
  });

  it("records, reverses and keeps the quoted snapshot unchanged", async () => {
    const recorded = await recordReservationPayment(
      mongo.client,
      mongo.db,
      bookingId.toString(),
      {
        kind: "deposit",
        amountMinor: 5000,
        currency: "USD",
        method: "bank_transfer",
        reference: "P15-RCPT",
        paidAt: "2027-04-20",
        confirm: true,
      },
      actor
    );
    expect(recorded.paidMinor).toBe(5000);
    expect(recorded.balanceMinor).toBe(15000);
    const deposit = recorded.entries.find((entry) => entry.reference === "P15-RCPT");
    const reversed = await reverseReservationPayment(
      mongo.client,
      mongo.db,
      bookingId.toString(),
      deposit!.id,
      { reason: "Phase 15 reversal", confirm: true },
      actor
    );
    expect(reversed.paidMinor).toBe(0);
    const booking = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ _id: bookingId });
    expect(booking?.total).toBe(200);
    expect(booking?.pricingSnapshot).toEqual({ total: 200, currency: "USD", immutable: true });
  });
});

describe("Phase 15 configuration B manual booking conflict", () => {
  let mongo: TestMongo;
  let roomId: ObjectId;
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "false";
    mongo = await createTestMongo("phase15-b");
    await initializeBookingSettings(mongo.db);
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
  });

  afterAll(async () => {
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("rejects a second overlapping manual booking on the same legacy room", async () => {
    const payload = {
      source: "telephone",
      guestName: "Manual Guest",
      guestEmail: "manual.guest@example.test",
      guestPhone: "+94770000041",
      checkIn: "2027-06-01",
      checkOut: "2027-06-03",
      adults: 2,
      children: 0,
      bookingMode: "rooms",
      items: [{ roomTypeId: roomId.toString(), quantity: 1 }],
      paymentMethod: "pay_at_property",
      priceDecision: "use_quoted_price",
      confirm: true,
    };
    await createManualBooking(mongo.client, mongo.db, { ...payload, idempotencyKey: "phase15-manual-1" }, actor);
    await expect(
      createManualBooking(
        mongo.client,
        mongo.db,
        { ...payload, guestEmail: "manual.guest2@example.test", idempotencyKey: "phase15-manual-2" },
        actor
      )
    ).rejects.toBeTruthy();
    const replay = await createManualBooking(
      mongo.client,
      mongo.db,
      { ...payload, idempotencyKey: "phase15-manual-1" },
      actor
    );
    expect(replay.reservation.guestEmail).toBe("manual.guest@example.test");
    const count = await mongo.db.collection(COLLECTION_NAMES.bookings).countDocuments({
      guestEmail: "manual.guest@example.test",
    });
    expect(count).toBe(1);
  });

  it("appends notes, rejects stale guest edits and rolls back a conflicting date change", async () => {
    const created = await createManualBooking(
      mongo.client,
      mongo.db,
      {
        source: "telephone",
        guestName: "Timeline Guest",
        guestEmail: "timeline.guest@example.test",
        guestPhone: "+94770000042",
        checkIn: "2027-08-01",
        checkOut: "2027-08-03",
        adults: 2,
        children: 0,
        bookingMode: "rooms",
        items: [{ roomTypeId: roomId.toString(), quantity: 1 }],
        paymentMethod: "pay_at_property",
        priceDecision: "use_quoted_price",
        confirm: true,
        idempotencyKey: "phase15-timeline-1",
      },
      actor
    );
    await createManualBooking(
      mongo.client,
      mongo.db,
      {
        source: "telephone",
        guestName: "Conflict Guest",
        guestEmail: "conflict.guest@example.test",
        guestPhone: "+94770000043",
        checkIn: "2027-08-04",
        checkOut: "2027-08-06",
        adults: 2,
        children: 0,
        bookingMode: "rooms",
        items: [{ roomTypeId: roomId.toString(), quantity: 1 }],
        paymentMethod: "pay_at_property",
        priceDecision: "use_quoted_price",
        confirm: true,
        idempotencyKey: "phase15-timeline-2",
      },
      actor
    );
    await appendReservationNote(mongo.db, created.reservation.id, { note: "Phase 15 note" }, actor);
    const noted = await getReservationDetail(mongo.db, created.reservation.id);
    expect(noted.reservation.internalNotes).toContain("Phase 15 note");
    await expect(
      updateReservationGuest(
        mongo.db,
        created.reservation.id,
        {
          guestName: "Stale Guest",
          guestEmail: "stale.guest@example.test",
          guestPhone: "+94770000042",
          expectedVersion: 0,
        },
        actor
      )
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
    const current = await getReservationDetail(mongo.db, created.reservation.id);
    await expect(
      applyReservationModification(
        mongo.client,
        mongo.db,
        created.reservation.id,
        {
          checkIn: "2027-08-04",
          checkOut: "2027-08-06",
          priceDecision: "keep_original_snapshot",
          expectedVersion: current.reservation.version,
          confirm: true,
          idempotencyKey: "phase15-modify-conflict",
        },
        actor
      )
    ).rejects.toBeTruthy();
    const stored = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({
      _id: new ObjectId(created.reservation.id),
    });
    expect(stored?.checkIn).toEqual(new Date("2027-08-01T00:00:00.000Z"));
    await transitionReservation(
      mongo.client,
      mongo.db,
      created.reservation.id,
      { status: "cancelled", confirm: true },
      actor
    );
    const cancelled = await getReservationDetail(mongo.db, created.reservation.id);
    expect(cancelled.reservation.status).toBe("cancelled");
  });
});
