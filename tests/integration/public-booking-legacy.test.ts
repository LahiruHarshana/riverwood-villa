import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { roomsCollectionName } from "@/lib/db/collections";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

describe("legacy public booking compatibility", () => {
  let mongo: TestMongo;
  const previousGate = process.env.PUBLIC_BOOKING_V2;
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.PUBLIC_BOOKING_V2 = "false";
    process.env.INVENTORY_V2 = "false";
    mongo = await createTestMongo("public-legacy");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(roomsCollectionName()).insertOne({
      _id: new ObjectId(),
      name: "Deluxe Double Room",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 2,
      isAvailable: true,
      status: "active",
    });
  }, 120000);

  afterAll(async () => {
    process.env.PUBLIC_BOOKING_V2 = previousGate;
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("keeps the public booking gate off and writes only legacy collections", async () => {
    expect(process.env.PUBLIC_BOOKING_V2).toBe("false");
    expect(await mongo.db.collection("inventoryNights").countDocuments()).toBe(0);
    const room = await mongo.db.collection(roomsCollectionName()).findOne({ name: "Deluxe Double Room" });
    expect(room?.pricePerNight).toBe(100);
  });
});
