import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { verifyInventoryV2Indexes } from "@/lib/db/inventory-indexes";
import {
  allocateMultipleRooms,
  createUnitBlocks,
  modifyReservationAllocation,
  releaseReservationInventory,
} from "@/lib/services/inventory-allocation";
import { archiveRoomUnit, createRoomUnit, restoreRoomUnit } from "@/lib/services/room-units";
import { createRoomUnitsBulk } from "@/lib/services/room-units-bulk";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

describe("physical inventory concurrency", () => {
  let ctx: TestMongo;
  let roomTypeId: string;

  beforeAll(async () => {
    ctx = await createTestMongo("concurrency");
    await initializeBookingSettings(ctx.db);
    const check = await verifyInventoryV2Indexes(ctx.db);
    expect(check.ok).toBe(true);
    roomTypeId = new ObjectId().toString();
    await ctx.db.collection(roomsCollectionName()).insertOne({
      _id: new ObjectId(roomTypeId),
      name: "Concurrency Room",
      slug: "concurrency-room",
      description: "Test",
      pricePerNight: 80,
      maxGuests: 2,
      bedrooms: 1,
      bathrooms: 1,
      amenities: [],
      images: [],
      isAvailable: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }, 120000);

  afterAll(async () => {
    await ctx.stop();
  });

  it("allows only one winner for duplicate normalized room number", async () => {
    const attempts = await Promise.allSettled([
      createRoomUnit(ctx.db, { roomTypeId, roomNumber: "X101", operationalStatus: "in_service" }),
      createRoomUnit(ctx.db, { roomTypeId, roomNumber: "x101", operationalStatus: "in_service" }),
    ]);
    const fulfilled = attempts.filter((a) => a.status === "fulfilled");
    const rejected = attempts.filter((a) => a.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
  });

  it("replays duplicate bulk submission with idempotency key", async () => {
    const payload = {
      roomTypeId,
      idempotencyKey: "bulk-concurrency-key",
      batch: { quantity: 2, prefix: "B", startNumber: 10, padding: 0 },
    };
    const first = await createRoomUnitsBulk(ctx.db, payload);
    const second = await createRoomUnitsBulk(ctx.db, payload);
    expect(second.map((u) => u.roomNumber)).toEqual(first.map((u) => u.roomNumber));
    const count = await ctx.db.collection(COLLECTION_NAMES.roomUnits).countDocuments({
      normalizedRoomNumber: { $in: first.map((u) => u.normalizedRoomNumber) },
    });
    expect(count).toBe(2);
  });

  it("rolls back overlapping bulk batch entirely", async () => {
    await createRoomUnit(ctx.db, { roomTypeId, roomNumber: "ROLL-9", operationalStatus: "in_service" });
    await expect(
      createRoomUnitsBulk(ctx.db, {
        roomTypeId,
        batch: { quantity: 2, roomNumbers: ["ROLL-8", "ROLL-9"] },
      })
    ).rejects.toBeInstanceOf(DomainError);
    const created = await ctx.db.collection(COLLECTION_NAMES.roomUnits).countDocuments({ roomNumber: "ROLL-8" });
    expect(created).toBe(0);
  });

  it("blocks archive when future allocations exist", async () => {
    const unit = await createRoomUnit(ctx.db, { roomTypeId, roomNumber: "ALLOC-1", operationalStatus: "in_service" });
    const reservationId = new ObjectId().toString();
    const tomorrow = new Date();
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 2);
    const checkIn = tomorrow.toISOString().slice(0, 10);
    const checkOutDate = new Date(tomorrow);
    checkOutDate.setUTCDate(checkOutDate.getUTCDate() + 2);
    const checkOut = checkOutDate.toISOString().slice(0, 10);

    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId,
      checkInKey: checkIn,
      checkOutKey: checkOut,
      lines: [{ roomTypeId, quantity: 1, preferredUnitIds: [unit._id.toString()] }],
      allocationType: "reservation",
      status: "confirmed",
    });

    await expect(archiveRoomUnit(ctx.db, unit._id.toString())).rejects.toBeInstanceOf(DomainError);
    await releaseReservationInventory(ctx.client, ctx.db, reservationId);
    const archived = await archiveRoomUnit(ctx.db, unit._id.toString());
    expect(archived.operationalStatus).toBe("archived");
  });

  it("restores an archived room when number remains unique", async () => {
    const archived = await createRoomUnit(ctx.db, { roomTypeId, roomNumber: "RESTORE-OK", operationalStatus: "in_service" });
    await archiveRoomUnit(ctx.db, archived._id.toString());
    const restored = await restoreRoomUnit(ctx.db, archived._id.toString());
    expect(restored.operationalStatus).toBe("in_service");
  });

  it("prevents double booking of the last available unit for a room type", async () => {
    const soloTypeId = new ObjectId().toString();
    await ctx.db.collection(roomsCollectionName()).insertOne({
      _id: new ObjectId(soloTypeId),
      name: "Solo inventory type",
      slug: `solo-${soloTypeId.slice(-6)}`,
      description: "Single unit type",
      pricePerNight: 50,
      maxGuests: 2,
      bedrooms: 1,
      bathrooms: 1,
      amenities: [],
      images: [],
      isAvailable: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const solo = await createRoomUnit(ctx.db, {
      roomTypeId: soloTypeId,
      roomNumber: `SOLO-${soloTypeId.slice(-4)}`,
      operationalStatus: "in_service",
    });
    const checkIn = "2099-06-10";
    const checkOut = "2099-06-12";
    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId: new ObjectId().toString(),
      checkInKey: checkIn,
      checkOutKey: checkOut,
      lines: [{ roomTypeId: soloTypeId, quantity: 1, preferredUnitIds: [solo._id.toString()] }],
      allocationType: "reservation",
      status: "confirmed",
    });
    await expect(
      allocateMultipleRooms(ctx.client, ctx.db, {
        reservationId: new ObjectId().toString(),
        checkInKey: checkIn,
        checkOutKey: checkOut,
        lines: [{ roomTypeId: soloTypeId, quantity: 1 }],
        allocationType: "reservation",
        status: "confirmed",
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("handles maintenance block versus reservation on same unit", async () => {
    const unit = await createRoomUnit(ctx.db, { roomTypeId, roomNumber: "BLOCK-1", operationalStatus: "in_service" });
    await createUnitBlocks(ctx.client, ctx.db, {
      unitIds: [unit._id.toString()],
      checkInKey: "2099-08-01",
      checkOutKey: "2099-08-04",
      allocationType: "maintenance",
      reason: "Maintenance",
    });
    await expect(
      allocateMultipleRooms(ctx.client, ctx.db, {
        reservationId: new ObjectId().toString(),
        checkInKey: "2099-08-02",
        checkOutKey: "2099-08-03",
        lines: [{ roomTypeId, quantity: 1, preferredUnitIds: [unit._id.toString()] }],
        allocationType: "reservation",
        status: "confirmed",
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("supports cancel versus modify coordination", async () => {
    const unit = await createRoomUnit(ctx.db, { roomTypeId, roomNumber: "MOD-1", operationalStatus: "in_service" });
    const reservationId = new ObjectId().toString();
    await allocateMultipleRooms(ctx.client, ctx.db, {
      reservationId,
      checkInKey: "2099-09-01",
      checkOutKey: "2099-09-03",
      lines: [{ roomTypeId, quantity: 1, preferredUnitIds: [unit._id.toString()] }],
      allocationType: "reservation",
      status: "confirmed",
    });
    const existing = await ctx.db.collection(COLLECTION_NAMES.inventoryNights).find({
      reservationId: new ObjectId(reservationId),
      active: true,
    }).toArray();
    const requested = [
      ...existing.map((n) => ({
        unitId: String(n.unitId),
        dateKey: n.dateKey,
        roomTypeId: String(n.roomTypeId),
      })),
      { unitId: unit._id.toString(), dateKey: "2099-09-03", roomTypeId },
    ];
    await modifyReservationAllocation(ctx.client, ctx.db, {
      reservationId,
      requested,
      status: "confirmed",
    });
    await releaseReservationInventory(ctx.client, ctx.db, reservationId);
    const nights = await ctx.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
      reservationId: new ObjectId(reservationId),
      active: true,
    });
    expect(nights).toBe(0);
  });
});