import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { assertInventoryIndexesOrFail, ensureInventoryV2Indexes, verifyInventoryV2Indexes } from "@/lib/db/inventory-indexes";
import { DomainError } from "@/lib/domain/errors";
import { createRoomUnit } from "@/lib/services/room-units";
import { ObjectId } from "mongodb";
import { roomsCollectionName } from "@/lib/db/collections";

describe("inventory index readiness", () => {
  let server: MongoMemoryServer;
  let client: MongoClient;
  const dbName = `riverwood_test_inventory_index_${Date.now()}`;

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    client = new MongoClient(server.getUri());
    await client.connect();
  });

  afterAll(async () => {
    await client.close();
    await server.stop();
  });

  it("reports missing indexes before setup", async () => {
    const db = client.db(`${dbName}_missing`);
    const check = await verifyInventoryV2Indexes(db);
    expect(check.ok).toBe(false);
    expect(check.missing.length).toBeGreaterThan(0);
    await expect(assertInventoryIndexesOrFail(db)).rejects.toBeInstanceOf(DomainError);
  });

  it("allows physical writes after isolated index setup", async () => {
    const db = client.db(`${dbName}_ready`);
    await ensureInventoryV2Indexes(db);
    const check = await verifyInventoryV2Indexes(db);
    expect(check.ok).toBe(true);
    const roomTypeId = new ObjectId().toString();
    await db.collection(roomsCollectionName()).insertOne({
      _id: new ObjectId(roomTypeId),
      name: "Index Ready",
      slug: "index-ready",
      description: "x",
      pricePerNight: 1,
      maxGuests: 1,
      bedrooms: 1,
      bathrooms: 1,
      amenities: [],
      images: [],
      isAvailable: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const unit = await createRoomUnit(db, { roomTypeId, roomNumber: "IDX-1", operationalStatus: "in_service" });
    expect(unit.roomNumber).toBe("IDX-1");
  });
});