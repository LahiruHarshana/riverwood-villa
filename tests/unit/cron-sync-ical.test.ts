import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { validateIcalImportUrl } from "@/lib/ical/ssrf";
import { ICAL_BOOKING_COM_SOURCE, syncIcalCalendars } from "@/lib/services/ical-sync";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

let routeMongo: TestMongo | null = null;
vi.mock("@/lib/mongodb", () => ({
  getMongoClient: async () => routeMongo?.client,
  getMongoDb: async () => routeMongo?.db,
}));

import { GET, POST } from "@/app/api/cron/sync-ical/route";

describe("cron sync-ical route auth", () => {
  const originalSecret = process.env.CRON_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
  });

  it("returns 503 when CRON_SECRET is unset and 401 when missing/invalid", async () => {
    delete process.env.CRON_SECRET;
    const res503 = await POST(new NextRequest("http://localhost/api/cron/sync-ical", { method: "POST" }));
    expect(res503.status).toBe(503);

    process.env.CRON_SECRET = "test-cron-secret";
    const res401Missing = await GET(new NextRequest("http://localhost/api/cron/sync-ical", { method: "GET" }));
    expect(res401Missing.status).toBe(401);

    const res401Wrong = await GET(
      new NextRequest("http://localhost/api/cron/sync-ical", {
        method: "GET",
        headers: { "x-cron-secret": "wrong" },
      })
    );
    expect(res401Wrong.status).toBe(401);

    routeMongo = await createTestMongo("ical-route-200");
    try {
      const res200 = await POST(
        new NextRequest("http://localhost/api/cron/sync-ical?dryRun=true", {
          method: "POST",
          headers: { authorization: "Bearer test-cron-secret" },
        })
      );
      expect(res200.status).toBe(200);
      const body = await res200.json();
      expect(body.ok).toBe(true);
      expect(body.dryRun).toBe(true);
    } finally {
      await routeMongo.stop();
      routeMongo = null;
    }
  }, 120000);
});

describe("SSRF URL validation", () => {
  it("rejects http:// and private/loopback IP ranges", () => {
    expect(() => validateIcalImportUrl("http://admin.booking.com/cal.ics")).toThrow(/HTTPS/i);
    expect(() => validateIcalImportUrl("https://localhost/cal.ics")).toThrow(/not allowed/i);
    expect(() => validateIcalImportUrl("https://127.0.0.1/cal.ics")).toThrow(/not allowed/i);
    expect(() => validateIcalImportUrl("https://10.0.0.5/cal.ics")).toThrow(/not allowed/i);
    expect(() => validateIcalImportUrl("https://192.168.1.10/cal.ics")).toThrow(/not allowed/i);
    expect(() => validateIcalImportUrl("https://169.254.169.254/latest/meta-data")).toThrow(/not allowed/i);
    expect(() => validateIcalImportUrl("https://[::1]/cal.ics")).toThrow(/not allowed/i);
    expect(validateIcalImportUrl("https://admin.booking.com/hotel/hoteladmin/ical.html?t=abc").hostname).toBe(
      "admin.booking.com"
    );
  });
});

describe("syncIcalCalendars service", () => {
  let mongo: TestMongo;
  let roomTypeId: ObjectId;
  let unitId: ObjectId;

  beforeAll(async () => {
    mongo = await createTestMongo("ical-sync");
    roomTypeId = new ObjectId();
    unitId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertOne({
      _id: roomTypeId,
      name: "Deluxe Room",
      slug: "deluxe-room",
      status: "active",
      isAvailable: true,
    });
    await mongo.db.collection(COLLECTION_NAMES.roomUnits).insertOne({
      _id: unitId,
      roomTypeId,
      roomNumber: "DLX-101",
      normalizedRoomNumber: "DLX-101",
      operationalStatus: "in_service",
      icalImportUrl: "https://admin.booking.com/ical/dlx-101.ics",
      icalSyncEnabled: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    });
  }, 120000);

  afterAll(async () => {
    await mongo.stop();
  });

  beforeEach(async () => {
    await mongo.db.collection(COLLECTION_NAMES.inventoryNights).deleteMany({});
  });

  it("inserts new OTA blocks, releases cancelled blocks, and NEVER overwrites website bookings", async () => {
    // 1. Existing website booking on 2027-06-11 and stale OTA block on 2027-06-20
    await mongo.db.collection(COLLECTION_NAMES.inventoryNights).insertMany([
      {
        _id: new ObjectId(),
        unitId,
        roomTypeId,
        dateKey: "2027-06-11",
        allocationType: "reservation",
        source: "public_booking",
        active: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        schemaVersion: 1,
      },
      {
        _id: new ObjectId(),
        unitId,
        roomTypeId,
        dateKey: "2027-06-20",
        allocationType: "ota_block",
        source: ICAL_BOOKING_COM_SOURCE,
        externalUid: "cancelled-ota",
        active: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        schemaVersion: 1,
      },
    ]);

    const feedBody = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:ota-stay-1",
      "DTSTART;VALUE=DATE:20270610",
      "DTEND;VALUE=DATE:20270613",
      "STATUS:CONFIRMED",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const mockFetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(feedBody, { status: 200 })));

    // Dry-run first: zero DB changes
    const drySummary = await syncIcalCalendars(mongo.client, mongo.db, {
      dryRun: true,
      fetchImpl: mockFetch,
      now: new Date("2027-01-01T00:00:00Z"),
    });
    expect(drySummary.dryRun).toBe(true);
    expect(drySummary.nightsAdded).toBe(2); // 2027-06-10 and 2027-06-12 (2027-06-11 is conflict)
    expect(drySummary.nightsReleased).toBe(1); // 2027-06-20
    expect(drySummary.conflicts).toHaveLength(1);
    expect(drySummary.conflicts[0].dateKey).toBe("2027-06-11");
    expect(
      await mongo.db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({ active: true })
    ).toBe(2);

    // Live run
    const liveSummary = await syncIcalCalendars(mongo.client, mongo.db, {
      dryRun: false,
      fetchImpl: mockFetch,
      now: new Date("2027-01-01T00:00:00Z"),
    });
    expect(liveSummary.dryRun).toBe(false);
    expect(liveSummary.syncedCount).toBe(1);
    expect(liveSummary.nightsAdded).toBe(2);
    expect(liveSummary.nightsReleased).toBe(1);
    expect(liveSummary.conflicts).toHaveLength(1);

    // Website booking on 2027-06-11 MUST remain untouched
    const websiteNight = await mongo.db
      .collection(COLLECTION_NAMES.inventoryNights)
      .findOne({ unitId, dateKey: "2027-06-11", active: true });
    expect(websiteNight?.allocationType).toBe("reservation");
    expect(websiteNight?.source).toBe("public_booking");

    // Cancelled OTA block on 2027-06-20 MUST be deactivated
    const releasedOta = await mongo.db
      .collection(COLLECTION_NAMES.inventoryNights)
      .findOne({ unitId, dateKey: "2027-06-20" });
    expect(releasedOta?.active).toBe(false);
    expect(releasedOta?.releaseReason).toBe("ical_sync_cancelled");
  });
});
