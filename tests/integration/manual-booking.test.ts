import { Collection, ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { createManualBooking, previewManualBooking } from "@/lib/services/manual-booking";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

const actor = { uid: "manual-booking-tester" };

function basePayload(roomId: string, overrides: Record<string, unknown> = {}) {
  return {
    source: "walk_in",
    guestName: "Nimali Fernando",
    guestEmail: "nimali@example.test",
    guestPhone: "+94770000111",
    checkIn: "2026-11-20",
    checkOut: "2026-11-23",
    adults: 2,
    children: 0,
    bookingMode: "rooms",
    items: [{ roomTypeId: roomId, quantity: 1 }],
    paymentMethod: "pay_at_property",
    specialRequests: "Late arrival",
    internalNotes: "Created by staff",
    priceDecision: "use_quoted_price",
    confirm: true,
    idempotencyKey: "manual-create-01",
    ...overrides,
  };
}

describe("legacy manual booking", () => {
  let mongo: TestMongo;
  let roomId: ObjectId;
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "false";
    mongo = await createTestMongo("manual-legacy");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" },
      { $set: { taxPercent: null, serviceChargePercent: null } }
    );
    roomId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertOne({
      _id: roomId,
      name: "Deluxe Double Room",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 4,
      isAvailable: true,
      status: "active",
    });
    await mongo.db.collection("roomBlocks").createIndex(
      { roomId: 1, dateKey: 1 },
      { unique: true, partialFilterExpression: { active: true } }
    );
    await mongo.db.collection(COLLECTION_NAMES.idempotencyKeys).createIndex({ key: 1 }, { unique: true });
  });

  afterAll(async () => {
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("previews a recorded room price without inventing taxes or deposits", async () => {
    const preview = await previewManualBooking(mongo.db, basePayload(roomId.toString()));
    expect(preview.available).toBe(true);
    expect(preview.quote.quotedTotal).toBe(300);
    expect(preview.quote.taxes.state).toBe("unconfigured");
    expect(preview.quote.taxes.amount).toBeNull();
    expect(preview.quote.deposit).toBeNull();
    expect(preview.quote.fx).toBeNull();
  });

  it("creates a legacy single-room reservation with source, snapshot and creation event", async () => {
    const created = await createManualBooking(mongo.client, mongo.db, basePayload(roomId.toString()), actor);
    expect(created.reservation.source).toBe("walk_in");
    expect(created.reservation.historicalTotal).toBe(300);
    expect(created.reservation.pricingSnapshot).toMatchObject({
      immutable: true,
      quotedTotal: 300,
      total: 300,
      inventoryAuthority: "roomBlocks",
    });
    expect(created.events.some((event) => event.type === "created")).toBe(true);
    const blocks = await mongo.db.collection("roomBlocks").countDocuments({
      bookingId: created.reservation.id,
      active: true,
    });
    expect(blocks).toBe(3);
    const v2Nights = await mongo.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
      reservationId: new ObjectId(created.reservation.id),
    });
    expect(v2Nights).toBe(0);
  });

  it("replays an idempotent retry without creating a second booking", async () => {
    const first = await createManualBooking(
      mongo.client,
      mongo.db,
      basePayload(roomId.toString(), {
        checkIn: "2026-11-24",
        checkOut: "2026-11-26",
        idempotencyKey: "manual-idem-01",
      }),
      actor
    );
    const second = await createManualBooking(
      mongo.client,
      mongo.db,
      basePayload(roomId.toString(), {
        checkIn: "2026-11-24",
        checkOut: "2026-11-26",
        idempotencyKey: "manual-idem-01",
      }),
      actor
    );
    expect(second.reservation.id).toBe(first.reservation.id);
    const count = await mongo.db.collection(COLLECTION_NAMES.bookings).countDocuments({
      guestEmail: "nimali@example.test",
      checkInKey: "2026-11-24",
    });
    expect(count).toBe(1);
  });

  it("returns a conflict and preserves the existing reservation", async () => {
    const before = await mongo.db.collection(COLLECTION_NAMES.bookings).countDocuments();
    await expect(
      createManualBooking(
        mongo.client,
        mongo.db,
        basePayload(roomId.toString(), { idempotencyKey: "manual-conflict-01" }),
        actor
      )
    ).rejects.toMatchObject({ code: "INVENTORY_CONFLICT" });
    const after = await mongo.db.collection(COLLECTION_NAMES.bookings).countDocuments();
    expect(after).toBe(before);
  });

  it("allows only one concurrent last-room booking", async () => {
    const payloadA = basePayload(roomId.toString(), {
      checkIn: "2026-12-01",
      checkOut: "2026-12-03",
      guestEmail: "concurrent.a@example.test",
      idempotencyKey: "manual-concurrent-a",
    });
    const payloadB = basePayload(roomId.toString(), {
      checkIn: "2026-12-01",
      checkOut: "2026-12-03",
      guestEmail: "concurrent.b@example.test",
      idempotencyKey: "manual-concurrent-b",
    });
    const results = await Promise.allSettled([
      createManualBooking(mongo.client, mongo.db, payloadA, actor),
      createManualBooking(mongo.client, mongo.db, payloadB, actor),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(DomainError);
  });

  it("rejects multi-room creates while Inventory V2 is disabled", async () => {
    await expect(
      createManualBooking(
        mongo.client,
        mongo.db,
        basePayload(roomId.toString(), {
          items: [{ roomTypeId: roomId.toString(), quantity: 2 }],
          idempotencyKey: "manual-multi-disabled",
        }),
        actor
      )
    ).rejects.toMatchObject({ code: "FEATURE_DISABLED" });
  });

  it("rolls back a failed allocation without leaving a partial reservation", async () => {
    const originalInsertMany = Collection.prototype.insertMany;
    const spy = vi.spyOn(Collection.prototype, "insertMany").mockImplementation(async function (docs, options) {
      if (this.collectionName === "roomBlocks") {
        throw new Error("forced allocation failure");
      }
      return originalInsertMany.call(this, docs, options);
    });

    try {
      const beforeBookings = await mongo.db.collection(COLLECTION_NAMES.bookings).countDocuments();
      const beforeItems = await mongo.db.collection(COLLECTION_NAMES.reservationItems).countDocuments();
      const beforeEvents = await mongo.db.collection(COLLECTION_NAMES.reservationEvents).countDocuments();
      const beforeBlocks = await mongo.db.collection("roomBlocks").countDocuments();

      await expect(
        createManualBooking(
          mongo.client,
          mongo.db,
          basePayload(roomId.toString(), {
            checkIn: "2026-12-20",
            checkOut: "2026-12-22",
            guestEmail: "rollback@example.test",
            idempotencyKey: "manual-rollback-01",
          }),
          actor
        )
      ).rejects.toThrow(/forced allocation failure/);

      expect(await mongo.db.collection(COLLECTION_NAMES.bookings).countDocuments()).toBe(beforeBookings);
      expect(await mongo.db.collection(COLLECTION_NAMES.reservationItems).countDocuments()).toBe(beforeItems);
      expect(await mongo.db.collection(COLLECTION_NAMES.reservationEvents).countDocuments()).toBe(beforeEvents);
      expect(await mongo.db.collection("roomBlocks").countDocuments()).toBe(beforeBlocks);
      expect(await mongo.db.collection(COLLECTION_NAMES.idempotencyKeys).countDocuments({ key: "manual-rollback-01" })).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it("stores a staff adjustment without rewriting the quoted snapshot total fields incorrectly", async () => {
    const created = await createManualBooking(
      mongo.client,
      mongo.db,
      basePayload(roomId.toString(), {
        checkIn: "2026-12-10",
        checkOut: "2026-12-12",
        priceDecision: "record_staff_adjustment",
        adjustedTotal: 180,
        adjustmentReason: "Walk-in goodwill",
        idempotencyKey: "manual-adjust-01",
      }),
      actor
    );
    expect(created.reservation.historicalTotal).toBe(180);
    expect(created.reservation.pricingSnapshot).toMatchObject({
      quotedTotal: 200,
      total: 180,
      adjustment: { reason: "Walk-in goodwill", actorUid: actor.uid },
    });
  });
});
