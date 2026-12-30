import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import {
  getBookingSettings,
  initializeBookingSettings,
  listBookingSettingsHistory,
  previewSavedBookingSettings,
  saveBookingSettings,
} from "@/lib/services/booking-settings";
import { createManualBooking } from "@/lib/services/manual-booking";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

function editableSettings(settings: Awaited<ReturnType<typeof getBookingSettings>>) {
  const { createdAt: _createdAt, updatedAt: _updatedAt, _id: _id, ...rest } = settings;
  void _createdAt;
  void _updatedAt;
  void _id;
  return rest;
}

describe("booking settings persistence", () => {
  let mongo: TestMongo;
  let roomId: ObjectId;
  const previousV2 = process.env.INVENTORY_V2;

  beforeAll(async () => {
    process.env.INVENTORY_V2 = "false";
    mongo = await createTestMongo("booking-settings");
    await initializeBookingSettings(mongo.db);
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
  });

  afterAll(async () => {
    process.env.INVENTORY_V2 = previousV2;
    await mongo.stop();
  });

  it("returns legacy defaults without inventing taxes, deposits or bank details", async () => {
    const settings = await getBookingSettings(mongo.db);
    expect(settings.confirmationMode).toBe("manual");
    expect(settings.taxPercent).toBeNull();
    expect(settings.depositPercent).toBeNull();
    expect(settings.bankTransfer.accountNumber).toBeNull();
    expect(settings.version).toBe(0);
  });

  it("saves a confirmed change, records redacted history and rejects a stale version", async () => {
    const current = await getBookingSettings(mongo.db);
    const saved = await saveBookingSettings(
      mongo.db,
      {
        expectedVersion: current.version,
        confirm: true,
        settings: {
          ...editableSettings(current),
          checkInTime: "14:00",
          checkOutTime: "11:00",
          bankTransfer: { ...current.bankTransfer, accountNumber: "9988776655" },
        },
      },
      { uid: "settings-admin" }
    );
    expect(saved.version).toBe(1);
    expect(saved.checkInTime).toBe("14:00");
    expect(saved.activation.automaticConfirmationActivated).toBe(false);

    const history = await listBookingSettingsHistory(mongo.db);
    expect(history[0]?.actorUid).toBe("settings-admin");
    expect(JSON.stringify(history[0]?.changes)).toContain("••••6655");
    expect(JSON.stringify(history[0]?.changes)).not.toContain("9988776655");

    await expect(
      saveBookingSettings(
        mongo.db,
        {
          expectedVersion: 0,
          confirm: true,
          settings: editableSettings(saved),
        },
        { uid: "other-admin" }
      )
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
  });

  it("previews missing FX without writing bookings and preserves historical totals", async () => {
    await createManualBooking(
      mongo.client,
      mongo.db,
      {
        source: "walk_in",
        guestName: "History Guest",
        guestEmail: "history@example.test",
        guestPhone: "+94770000222",
        checkIn: "2026-12-01",
        checkOut: "2026-12-03",
        adults: 2,
        children: 0,
        bookingMode: "rooms",
        items: [{ roomTypeId: roomId.toString(), quantity: 1 }],
        paymentMethod: "pay_at_property",
        priceDecision: "use_quoted_price",
        confirm: true,
        idempotencyKey: "settings-history-booking",
      },
      { uid: "settings-admin" }
    );
    const before = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ guestEmail: "history@example.test" });
    const current = await getBookingSettings(mongo.db);
    const preview = await previewSavedBookingSettings(mongo.db, {
      settings: {
        ...editableSettings(current),
        taxPercent: 10,
      },
    });
    expect(preview.createdBooking).toBe(false);
    expect(preview.missing.some((item) => item.includes("USD to LKR"))).toBe(true);
    expect(await mongo.db.collection(COLLECTION_NAMES.bookings).countDocuments({ guestEmail: "preview@example.test" })).toBe(0);

    await saveBookingSettings(
      mongo.db,
      {
        expectedVersion: current.version,
        confirm: true,
        settings: { ...editableSettings(current), taxPercent: 10 },
      },
      { uid: "settings-admin" }
    );
    const after = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ _id: before?._id });
    expect(after?.total).toBe(before?.total);
    expect(after?.pricingSnapshot).toEqual(before?.pricingSnapshot);
  });

  it("rejects Inventory V2 activation from the settings payload", async () => {
    const current = await getBookingSettings(mongo.db);
    await expect(
      saveBookingSettings(
        mongo.db,
        {
          expectedVersion: current.version,
          confirm: true,
          settings: {
            ...editableSettings(current),
            featureFlags: { inventoryV2Ready: true },
          },
        },
        { uid: "settings-admin" }
      )
    ).rejects.toMatchObject({ code: "FEATURE_DISABLED" });
  });
});
