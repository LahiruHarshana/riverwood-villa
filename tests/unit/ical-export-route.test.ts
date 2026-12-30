import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

let testMongo: TestMongo;

vi.mock("@/lib/mongodb", () => ({
  getMongoDb: async () => testMongo.db,
}));

import { GET } from "@/app/api/ical/export/[roomIdOrSlug]/route";

describe("GET /api/ical/export/[roomIdOrSlug]", () => {
  const token = "a".repeat(64);

  beforeAll(async () => {
    testMongo = await createTestMongo("ical-export");
    const roomTypeId = new ObjectId();
    const unitId = new ObjectId();
    await testMongo.db.collection(roomsCollectionName()).insertOne({
      _id: roomTypeId,
      name: "Deluxe Room",
      slug: "deluxe-room",
      status: "active",
      isAvailable: true,
    });
    await testMongo.db.collection(COLLECTION_NAMES.roomUnits).insertOne({
      _id: unitId,
      roomTypeId,
      roomNumber: "DLX-101",
      normalizedRoomNumber: "DLX-101",
      operationalStatus: "in_service",
      icalExportToken: token,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    });

    const today = new Date().toISOString().slice(0, 10);
    await testMongo.db.collection(COLLECTION_NAMES.inventoryNights).insertOne({
      _id: new ObjectId(),
      unitId,
      roomTypeId,
      dateKey: today,
      allocationType: "reservation",
      source: "public_booking",
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      schemaVersion: 1,
    });
  }, 120000);

  afterAll(async () => {
    await testMongo.stop();
  });

  it("rejects missing or invalid token with 401 and unknown target with 404", async () => {
    const res401Missing = await GET(
      new NextRequest("http://localhost/api/ical/export/dlx-101"),
      { params: Promise.resolve({ roomIdOrSlug: "dlx-101" }) }
    );
    expect(res401Missing.status).toBe(401);

    const res401Wrong = await GET(
      new NextRequest("http://localhost/api/ical/export/dlx-101?token=wrong"),
      { params: Promise.resolve({ roomIdOrSlug: "dlx-101" }) }
    );
    expect(res401Wrong.status).toBe(401);

    const res404 = await GET(
      new NextRequest(`http://localhost/api/ical/export/unknown-unit?token=${token}`),
      { params: Promise.resolve({ roomIdOrSlug: "unknown-unit" }) }
    );
    expect(res404.status).toBe(404);
  });

  it("returns valid text/calendar output for a valid token", async () => {
    const res = await GET(
      new NextRequest(`http://localhost/api/ical/export/dlx-101?token=${token}`),
      { params: Promise.resolve({ roomIdOrSlug: "dlx-101" }) }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toContain("dlx-101.ics");
    expect(res.headers.get("cache-control")).toBe("no-store, max-age=0");

    const body = await res.text();
    expect(body).toContain("BEGIN:VCALENDAR\r\n");
    expect(body).toContain("SUMMARY:Reserved\r\n");
    expect(body).toContain("END:VCALENDAR\r\n");
  });
});
