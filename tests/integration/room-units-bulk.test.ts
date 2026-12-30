import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { ensureInventoryV2Indexes } from "@/lib/db/inventory-indexes";
import { createRoomUnitsBulk, previewBulkRoomUnits } from "@/lib/services/room-units-bulk";
import { createRoomUnit } from "@/lib/services/room-units";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

describe("room units bulk", () => {
  let ctx: TestMongo;
  let roomTypeId: string;

  beforeAll(async () => {
    ctx = await createTestMongo("units-bulk");
    await ensureInventoryV2Indexes(ctx.db);
    roomTypeId = new ObjectId().toString();
    await ctx.db.collection(roomsCollectionName()).insertOne({
      _id: new ObjectId(roomTypeId),
      name: "Bulk Test Type",
      slug: "bulk-test",
      description: "Bulk",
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
  }, 120000);

  afterAll(async () => {
    await ctx.stop();
  });

  it("previews and creates atomically", async () => {
    const preview = await previewBulkRoomUnits(ctx.db, {
      roomTypeId,
      batch: { quantity: 3, prefix: "T", startNumber: 1, padding: 2 },
    });
    expect(preview.roomNumbers).toEqual(["T01", "T02", "T03"]);

    const created = await createRoomUnitsBulk(ctx.db, {
      roomTypeId,
      batch: { quantity: 3, prefix: "T", startNumber: 1, padding: 2 },
    });
    expect(created).toHaveLength(3);
  });

  it("rejects conflicting batch", async () => {
    await createRoomUnit(ctx.db, { roomTypeId, roomNumber: "T99", operationalStatus: "in_service" });
    await expect(
      createRoomUnitsBulk(ctx.db, {
        roomTypeId,
        batch: { quantity: 1, roomNumbers: ["T99"] },
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});