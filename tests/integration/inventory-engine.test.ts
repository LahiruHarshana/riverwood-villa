import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { searchAvailability } from "@/lib/services/availability";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import {
  allocateEntireVilla,
  allocateMultipleRooms,
  createUnitBlocks,
  loadActiveAllocationForReservation,
  modifyReservationAllocation,
  releaseReservationInventory,
} from "@/lib/services/inventory-allocation";
import { expirePendingHolds } from "@/lib/services/inventory-allocation";
import { createRoomUnit } from "@/lib/services/room-units";
import { upsertVillaConfiguration } from "@/lib/services/villa-inventory";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

describe("inventory engine integration", () => {
  let ctx: TestMongo;
  let roomTypeId: string;
  let unitA: string;
  let unitB: string;

  beforeAll(async () => {
    ctx = await createTestMongo("engine");
    await initializeBookingSettings(ctx.db);
    await ctx.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" },
      { $set: { entireVillaEnabled: true, physicalMappingApproved: true } }
    );

    const roomTypeObjectId = new ObjectId();
    roomTypeId = roomTypeObjectId.toString();
    await ctx.db.collection(roomsCollectionName()).insertOne({
      _id: roomTypeObjectId,
      name: "Test Double",
      slug: "test-double",
      description: "Integration test room type",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 2,
      bedrooms: 1,
      bathrooms: 1,
      amenities: [],
      images: [],
      isAvailable: true,
      status: "active",
      lifecycleStatus: "published",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const a = await createRoomUnit(ctx.db, {
      roomTypeId,
      roomNumber: "R1",
      operationalStatus: "in_service",
    });
    const b = await createRoomUnit(ctx.db, {
      roomTypeId,
      roomNumber: "R2",
      operationalStatus: "in_service",
    });
    unitA = a._id.toString();
    unitB = b._id.toString();

    await upsertVillaConfiguration(ctx.db, {
      name: "Entire Villa",
      enabled: true,
      includedUnitIds: [unitA, unitB],
      excludedUnitIds: [],
      mappingApproved: true,
      maxGuests: 4,
    });
  }, 120000);

  afterAll(async () => {
    await ctx.stop();
  });

  it("allows two units of the same type on the same nights", async () => {
    const r1 = new ObjectId().toString();
    const r2 = new ObjectId().toString();

    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId: r1,
      checkInKey: "2026-07-01",
      checkOutKey: "2026-07-03",
      lines: [{ roomTypeId, quantity: 1 }],
      allocationType: "reservation",
      status: "confirmed",
    });

    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId: r2,
      checkInKey: "2026-07-01",
      checkOutKey: "2026-07-03",
      lines: [{ roomTypeId, quantity: 1 }],
      allocationType: "reservation",
      status: "confirmed",
    });

    const nights = await ctx.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
      dateKey: "2026-07-01",
      active: true,
    });
    expect(nights).toBe(2);

    await releaseReservationInventory(ctx.client, ctx.db, r1, "test_cleanup");
    await releaseReservationInventory(ctx.client, ctx.db, r2, "test_cleanup");
  });

  it("rejects over-allocation and rolls back partially", async () => {
    const ok = new ObjectId().toString();
    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId: ok,
      checkInKey: "2026-07-10",
      checkOutKey: "2026-07-12",
      lines: [{ roomTypeId, quantity: 2 }],
      allocationType: "reservation",
      status: "confirmed",
    });

    const failId = new ObjectId().toString();
    await expect(
      allocateMultipleRooms(ctx.client, ctx.db, {
        reservationId: failId,
        checkInKey: "2026-07-10",
        checkOutKey: "2026-07-12",
        lines: [{ roomTypeId, quantity: 1 }],
        allocationType: "reservation",
        status: "confirmed",
      })
    ).rejects.toBeInstanceOf(DomainError);

    const leaked = await ctx.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
      reservationId: new ObjectId(failId),
      active: true,
    });
    expect(leaked).toBe(0);

    await releaseReservationInventory(ctx.client, ctx.db, ok, "test_cleanup");
  });

  it("makes contiguous stay required (split availability is not enough)", async () => {
    // Block unit A on night 1, unit B on night 2 → no continuous unit for 2-night stay
    await createUnitBlocks(ctx.client, ctx.db, {
      unitIds: [unitA],
      checkInKey: "2026-08-01",
      checkOutKey: "2026-08-02",
      allocationType: "maintenance",
    });
    await createUnitBlocks(ctx.client, ctx.db, {
      unitIds: [unitB],
      checkInKey: "2026-08-02",
      checkOutKey: "2026-08-03",
      allocationType: "maintenance",
    });

    const availability = await searchAvailability(ctx.db, {
      checkInKey: "2026-08-01",
      checkOutKey: "2026-08-03",
      roomTypeIds: [roomTypeId],
      includeUnitIdsInResult: true,
      publicOnly: false,
    });

    const row = availability.roomTypes.find((r) => r.roomTypeId === roomTypeId);
    expect(row?.availableUnitCount).toBe(0);
  });

  it("entire villa conflicts with individual booking and vice versa", async () => {
    const individual = new ObjectId().toString();
    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId: individual,
      checkInKey: "2026-09-01",
      checkOutKey: "2026-09-04",
      lines: [{ roomTypeId, quantity: 1, preferredUnitIds: [unitA] }],
      allocationType: "reservation",
      status: "confirmed",
    });

    const villaId = new ObjectId().toString();
    await expect(
      allocateEntireVilla(ctx.client, ctx.db, {
        reservationId: villaId,
        checkInKey: "2026-09-01",
        checkOutKey: "2026-09-04",
        allocationType: "reservation",
        status: "confirmed",
      })
    ).rejects.toBeInstanceOf(DomainError);

    await releaseReservationInventory(ctx.client, ctx.db, individual, "test_cleanup");

    await allocateEntireVilla(ctx.client, ctx.db, {
      reservationId: villaId,
      checkInKey: "2026-09-01",
      checkOutKey: "2026-09-04",
      allocationType: "reservation",
      status: "confirmed",
    });

    await expect(
      allocateMultipleRooms(ctx.client, ctx.db, {
        reservationId: new ObjectId().toString(),
        checkInKey: "2026-09-01",
        checkOutKey: "2026-09-04",
        lines: [{ roomTypeId, quantity: 1 }],
        allocationType: "reservation",
        status: "confirmed",
      })
    ).rejects.toBeInstanceOf(DomainError);

    await releaseReservationInventory(ctx.client, ctx.db, villaId, "test_cleanup");
  });

  it("modification KEEP/ACQUIRE/RELEASE preserves overlap and rolls back on conflict", async () => {
    const reservationId = new ObjectId().toString();
    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId,
      checkInKey: "2026-10-01",
      checkOutKey: "2026-10-04",
      lines: [{ roomTypeId, quantity: 1, preferredUnitIds: [unitA] }],
      allocationType: "reservation",
      status: "confirmed",
    });

    await ctx.db.collection(COLLECTION_NAMES.bookings).insertOne({
      _id: new ObjectId(reservationId),
      version: 1,
      status: "confirmed",
    });

    await loadActiveAllocationForReservation(ctx.db, reservationId);
    const requested = [
      { unitId: unitA, dateKey: "2026-10-02", roomTypeId },
      { unitId: unitA, dateKey: "2026-10-03", roomTypeId },
      { unitId: unitA, dateKey: "2026-10-04", roomTypeId },
    ];

    const diff = await modifyReservationAllocation(ctx.client, ctx.db, {
      reservationId,
      expectedVersion: 1,
      requested,
      status: "confirmed",
    });

    expect(diff.KEEP.map((n) => n.dateKey).sort()).toEqual(["2026-10-02", "2026-10-03"]);
    expect(diff.ACQUIRE.map((n) => n.dateKey)).toEqual(["2026-10-04"]);
    expect(diff.RELEASE.map((n) => n.dateKey)).toEqual(["2026-10-01"]);

    const after = await loadActiveAllocationForReservation(ctx.db, reservationId);
    expect(after.map((n) => n.dateKey).sort()).toEqual(["2026-10-02", "2026-10-03", "2026-10-04"]);

    // Conflict: occupy 2026-10-05 on unit A then try to extend
    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId: new ObjectId().toString(),
      checkInKey: "2026-10-05",
      checkOutKey: "2026-10-06",
      lines: [{ roomTypeId, quantity: 1, preferredUnitIds: [unitA] }],
      allocationType: "reservation",
      status: "confirmed",
    });

    await expect(
      modifyReservationAllocation(ctx.client, ctx.db, {
        reservationId,
        expectedVersion: 2,
        requested: [
          ...requested,
          { unitId: unitA, dateKey: "2026-10-05", roomTypeId },
        ],
        status: "confirmed",
      })
    ).rejects.toBeInstanceOf(DomainError);

    const preserved = await loadActiveAllocationForReservation(ctx.db, reservationId);
    expect(preserved.map((n) => n.dateKey).sort()).toEqual(["2026-10-02", "2026-10-03", "2026-10-04"]);

    await releaseReservationInventory(ctx.client, ctx.db, reservationId, "test_cleanup");
  });

  it("expires pending holds idempotently and releases inventory", async () => {
    const reservationId = new ObjectId().toString();
    const past = new Date("2020-01-01T00:00:00.000Z");

    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId,
      checkInKey: "2026-11-01",
      checkOutKey: "2026-11-03",
      lines: [{ roomTypeId, quantity: 1, preferredUnitIds: [unitA] }],
      allocationType: "pending_hold",
      status: "pending",
      holdExpiresAt: past,
    });

    await ctx.db.collection(COLLECTION_NAMES.bookings).insertOne({
      _id: new ObjectId(reservationId),
      status: "pending",
      version: 1,
    });

    const first = await expirePendingHolds(ctx.client, ctx.db, new Date());
    expect(first.expiredReservationIds).toContain(reservationId);

    const active = await ctx.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
      reservationId: new ObjectId(reservationId),
      active: true,
    });
    expect(active).toBe(0);

    // Second run is safe/idempotent — no active holds remain to expire.
    const second = await expirePendingHolds(ctx.client, ctx.db, new Date());
    expect(second.expiredReservationIds).toEqual([]);

    const booking = await ctx.db.collection(COLLECTION_NAMES.bookings).findOne({
      _id: new ObjectId(reservationId),
    });
    expect(booking?.status).toBe("expired");
  });

  it("handles concurrent competition for the last room", async () => {
    // Occupy one unit
    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId: new ObjectId().toString(),
      checkInKey: "2026-12-01",
      checkOutKey: "2026-12-03",
      lines: [{ roomTypeId, quantity: 1, preferredUnitIds: [unitA] }],
      allocationType: "reservation",
      status: "confirmed",
    });

    const a = allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId: new ObjectId().toString(),
      checkInKey: "2026-12-01",
      checkOutKey: "2026-12-03",
      lines: [{ roomTypeId, quantity: 1 }],
      allocationType: "reservation",
      status: "confirmed",
    });
    const b = allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId: new ObjectId().toString(),
      checkInKey: "2026-12-01",
      checkOutKey: "2026-12-03",
      lines: [{ roomTypeId, quantity: 1 }],
      allocationType: "reservation",
      status: "confirmed",
    });

    const results = await Promise.allSettled([a, b]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const activeUnits = await ctx.db
      .collection(COLLECTION_NAMES.inventoryNights)
      .distinct("unitId", { dateKey: "2026-12-01", active: true });
    expect(activeUnits.length).toBe(2);
  });

  it("rejects duplicate room numbers", async () => {
    await expect(
      createRoomUnit(ctx.db, {
        roomTypeId,
        roomNumber: "R1",
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("prevents maintenance over confirmed reservation", async () => {
    const reservationId = new ObjectId().toString();
    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId,
      checkInKey: "2027-01-01",
      checkOutKey: "2027-01-03",
      lines: [{ roomTypeId, quantity: 1, preferredUnitIds: [unitA] }],
      allocationType: "reservation",
      status: "confirmed",
    });

    await expect(
      createUnitBlocks(ctx.client, ctx.db, {
        unitIds: [unitA],
        checkInKey: "2027-01-01",
        checkOutKey: "2027-01-02",
        allocationType: "maintenance",
      })
    ).rejects.toBeInstanceOf(DomainError);

    await releaseReservationInventory(ctx.client, ctx.db, reservationId, "test_cleanup");
  });
});
