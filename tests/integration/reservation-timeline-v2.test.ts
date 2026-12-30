import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { ensureInventoryV2Indexes } from "@/lib/db/inventory-indexes";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { createManualBooking } from "@/lib/services/manual-booking";
import { loadReservationTimeline } from "@/lib/services/reservation-timeline";
import { createRoomUnit } from "@/lib/services/room-units";
import { upsertVillaConfiguration } from "@/lib/services/villa-inventory";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

describe("isolated V2 reservation timeline", () => {
  let mongo: TestMongo;
  let roomTypeId: ObjectId;
  let unitA: string;
  let unitB: string;
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "true";
    mongo = await createTestMongo("timeline-v2");
    await initializeBookingSettings(mongo.db);
    await mongo.db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" },
      { $set: { multiRoomEnabled: true, entireVillaEnabled: true, taxPercent: null, serviceChargePercent: null } }
    );
    await ensureInventoryV2Indexes(mongo.db);
    roomTypeId = new ObjectId();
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
      roomNumber: "V2-1",
      operationalStatus: "in_service",
    });
    const b = await createRoomUnit(mongo.db, {
      roomTypeId: roomTypeId.toString(),
      roomNumber: "V2-2",
      operationalStatus: "in_service",
    });
    unitA = a._id.toString();
    unitB = b._id.toString();
    await upsertVillaConfiguration(mongo.db, {
      name: "Entire Villa",
      enabled: true,
      includedUnitIds: [unitA, unitB],
      excludedUnitIds: [],
      mappingApproved: true,
      maxGuests: 4,
    });
    await mongo.db.collection(COLLECTION_NAMES.villaConfigurations).updateOne(
      {},
      { $set: { basePriceMinor: 40000, currency: "USD" } }
    );
    await createManualBooking(
      mongo.client,
      mongo.db,
      {
        source: "walk_in",
        guestName: "Hold Guest",
        guestEmail: "hold@example.test",
        guestPhone: "+94770000444",
        checkIn: "2026-11-20",
        checkOut: "2026-11-22",
        adults: 2,
        children: 0,
        bookingMode: "rooms",
        items: [{ roomTypeId: roomTypeId.toString(), quantity: 1 }],
        paymentMethod: "pay_at_property",
        priceDecision: "use_quoted_price",
        confirm: true,
        idempotencyKey: "timeline-v2-hold-01",
      },
      { uid: "timeline-v2" }
    );
    await createManualBooking(
      mongo.client,
      mongo.db,
      {
        source: "travel_agent",
        guestName: "Villa Guest",
        guestEmail: "villa@example.test",
        guestPhone: "+94770000445",
        checkIn: "2026-12-01",
        checkOut: "2026-12-03",
        adults: 2,
        children: 0,
        bookingMode: "entire_villa",
        items: [],
        paymentMethod: "pay_at_property",
        priceDecision: "use_quoted_price",
        confirm: true,
        idempotencyKey: "timeline-v2-villa-01",
      },
      { uid: "timeline-v2" }
    );
    await mongo.db.collection(COLLECTION_NAMES.inventoryNights).insertOne({
      unitId: new ObjectId(unitA),
      roomTypeId,
      dateKey: "2026-11-24",
      allocationType: "maintenance",
      active: true,
      source: "timeline-test",
      createdAt: new Date(),
      updatedAt: new Date(),
      schemaVersion: 1,
    });
  }, 120000);

  afterAll(async () => {
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("shows pending holds, maintenance blocks and villa occupancy on included units", async () => {
    const holdRange = await loadReservationTimeline(mongo.db, { startDate: "2026-11-20", view: "week" });
    expect(holdRange.inventoryAuthority).toBe("inventoryNights");
    expect(holdRange.rows.some((row) => row.kind === "legacy_room_type")).toBe(false);
    const unitRow = holdRange.rows.find((row) => row.kind === "physical_unit" && row.bars.some((bar) => bar.displayState === "pending_hold"));
    expect(unitRow).toBeTruthy();
    expect(holdRange.rows.some((row) => row.bars.some((bar) => bar.displayState === "maintenance"))).toBe(true);

    const villaRange = await loadReservationTimeline(mongo.db, { startDate: "2026-12-01", view: "week" });
    const occupiedUnits = villaRange.rows.filter(
      (row) => row.kind === "physical_unit" && row.bars.some((bar) => bar.bookingMode === "entire_villa" || bar.guestName === "Villa Guest")
    );
    expect(occupiedUnits).toHaveLength(2);
    expect(villaRange.rows.some((row) => row.kind === "villa_band" && row.bars.length > 0)).toBe(true);
    const blocks = await mongo.db.collection("roomBlocks").countDocuments();
    expect(blocks).toBe(0);
  });
});
