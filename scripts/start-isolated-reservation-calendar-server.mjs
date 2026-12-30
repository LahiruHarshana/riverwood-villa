#!/usr/bin/env node
import { createHmac, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = process.env.PLAYWRIGHT_RESERVATION_CALENDAR_PORT || "3017";
const dbName = `riverwood_test_reservation_calendar_${Date.now()}`;
const secret = process.env.RIVERWOOD_ISOLATED_TEST_AUTH_SECRET || randomBytes(24).toString("hex");
const cookie = `isolated-test.${createHmac("sha256", secret).update("riverwood-isolated-admin").digest("hex")}`;

if (!dbName.startsWith("riverwood_test_")) {
  throw new Error("Refusing to start isolated reservation calendar server with an unsafe database name.");
}

const replSet = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: "wiredTiger" },
});
const uri = replSet.getUri();

{
  const { MongoClient, ObjectId } = await import("mongodb");
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);
  const deluxeId = new ObjectId();
  const familyId = new ObjectId();
  const unitA = new ObjectId();
  const unitB = new ObjectId();
  const pendingId = new ObjectId();
  const confirmedId = new ObjectId();
  const checkedInId = new ObjectId();
  const conflictId = new ObjectId();
  const villaId = new ObjectId();

  await db.collection("bookingSettings").insertOne({
    _id: "default",
    confirmationMode: "manual",
    pendingHoldEnabled: true,
    pendingHoldDurationHours: null,
    pendingHoldExtendable: true,
    autoExpirePending: false,
    multiRoomEnabled: true,
    entireVillaEnabled: false,
    minStayNights: 1,
    maxStayNights: 30,
    allowSameDayBooking: true,
    reservationLeadTimeHours: 0,
    propertyTimezone: "Asia/Colombo",
    checkInTime: "14:00",
    checkOutTime: "11:00",
    baseCurrency: "USD",
    supportedCurrencies: ["USD", "LKR"],
    exchangeRates: [],
    paymentMethods: ["pay_at_property", "bank_transfer"],
    depositEnabled: false,
    depositPercent: null,
    taxPercent: null,
    serviceChargePercent: null,
    childPolicy: { childAgeMax: null, infantAgeMax: null, childrenCountTowardMaxGuests: true },
    physicalMappingApproved: false,
    inventoryMigrationReconciled: false,
    featureFlags: { inventoryV2Ready: false },
    schemaVersion: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  await db.collection("rooms").insertMany([
    {
      _id: deluxeId,
      name: "Deluxe Double Room",
      slug: "deluxe-double-room",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 4,
      isAvailable: true,
      status: "active",
      createdAt: new Date(),
    },
    {
      _id: familyId,
      name: "Family Room",
      slug: "family-room",
      pricePerNight: 140,
      currency: "USD",
      maxGuests: 4,
      isAvailable: true,
      status: "active",
      createdAt: new Date(),
    },
  ]);

  await db.collection("roomUnits").insertMany([
    {
      _id: unitA,
      roomTypeId: deluxeId,
      roomNumber: "D1",
      normalizedRoomNumber: "d1",
      operationalStatus: "in_service",
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      _id: unitB,
      roomTypeId: deluxeId,
      roomNumber: "D2",
      normalizedRoomNumber: "d2",
      operationalStatus: "in_service",
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]);

  await db.collection("villaConfigurations").insertOne({
    name: "Entire Villa",
    publicDisplayName: "Entire Villa",
    enabled: true,
    includedUnitIds: [unitA, unitB],
    excludedUnitIds: [],
    mappingApproved: false,
    maxGuests: 8,
    configurationVersion: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  await db.collection("bookings").insertMany([
    {
      _id: pendingId,
      bookingReference: "RW-CAL-PENDING",
      roomId: deluxeId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "Pending Guest",
      guestEmail: "pending.calendar@example.test",
      guestPhone: "+94770001001",
      checkIn: new Date("2026-11-10T00:00:00.000Z"),
      checkOut: new Date("2026-11-13T00:00:00.000Z"),
      status: "pending",
      source: "walk_in",
      total: 300,
      currency: "USD",
      version: 0,
      createdAt: new Date(),
    },
    {
      _id: confirmedId,
      bookingReference: "RW-CAL-CONF",
      roomId: deluxeId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "Confirmed Guest",
      guestEmail: "confirmed.calendar@example.test",
      guestPhone: "+94770001002",
      checkIn: new Date("2026-11-16T00:00:00.000Z"),
      checkOut: new Date("2026-11-18T00:00:00.000Z"),
      status: "confirmed",
      source: "telephone",
      total: 200,
      currency: "USD",
      version: 0,
      createdAt: new Date(),
    },
    {
      _id: checkedInId,
      bookingReference: "RW-CAL-INHOUSE",
      roomId: deluxeId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "In House Guest",
      guestEmail: "inhouse.calendar@example.test",
      guestPhone: "+94770001003",
      checkIn: new Date("2026-11-18T00:00:00.000Z"),
      checkOut: new Date("2026-11-20T00:00:00.000Z"),
      status: "checked_in",
      source: "website",
      total: 200,
      currency: "USD",
      version: 0,
      createdAt: new Date(),
    },
    {
      _id: conflictId,
      bookingReference: "RW-CAL-CONFLICT",
      roomId: deluxeId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "Conflict Guest",
      guestEmail: "conflict.calendar@example.test",
      guestPhone: "+94770001004",
      checkIn: new Date("2026-11-14T00:00:00.000Z"),
      checkOut: new Date("2026-11-16T00:00:00.000Z"),
      status: "confirmed",
      source: "booking_com",
      total: 200,
      currency: "USD",
      version: 0,
      createdAt: new Date(),
    },
    {
      _id: villaId,
      bookingReference: "RW-CAL-VILLA",
      roomId: "",
      roomName: "Entire Villa",
      guestName: "Villa Guest",
      guestEmail: "villa.calendar@example.test",
      guestPhone: "+94770001005",
      checkIn: new Date("2026-11-21T00:00:00.000Z"),
      checkOut: new Date("2026-11-23T00:00:00.000Z"),
      status: "confirmed",
      bookingMode: "entire_villa",
      source: "travel_agent",
      total: 800,
      currency: "USD",
      version: 0,
      createdAt: new Date(),
    },
  ]);

  await db.collection("roomBlocks").insertMany([
    ...["2026-11-10", "2026-11-11", "2026-11-12"].map((dateKey) => ({
      roomId: deluxeId.toString(),
      bookingId: pendingId.toString(),
      dateKey,
      active: true,
      status: "pending",
    })),
    ...["2026-11-14", "2026-11-15"].map((dateKey) => ({
      roomId: deluxeId.toString(),
      bookingId: conflictId.toString(),
      dateKey,
      active: true,
      status: "confirmed",
    })),
    ...["2026-11-16", "2026-11-17"].map((dateKey) => ({
      roomId: deluxeId.toString(),
      bookingId: confirmedId.toString(),
      dateKey,
      active: true,
      status: "confirmed",
    })),
    ...["2026-11-18", "2026-11-19"].map((dateKey) => ({
      roomId: deluxeId.toString(),
      bookingId: checkedInId.toString(),
      dateKey,
      active: true,
      status: "checked_in",
    })),
  ]);

  await db.collection("inventoryNights").insertMany([
    {
      unitId: unitA,
      roomTypeId: deluxeId,
      dateKey: "2026-11-12",
      allocationType: "maintenance",
      active: true,
      source: "isolated-reservation-calendar",
      createdAt: new Date(),
      updatedAt: new Date(),
      schemaVersion: 1,
    },
    {
      unitId: unitB,
      roomTypeId: deluxeId,
      dateKey: "2026-11-13",
      allocationType: "owner_block",
      active: true,
      source: "isolated-reservation-calendar",
      createdAt: new Date(),
      updatedAt: new Date(),
      schemaVersion: 1,
    },
    ...["2026-11-21", "2026-11-22"].flatMap((dateKey) =>
      [unitA, unitB].map((unitId) => ({
        unitId,
        roomTypeId: deluxeId,
        dateKey,
        allocationType: "reservation",
        reservationId: villaId,
        status: "confirmed",
        active: true,
        source: "isolated-reservation-calendar",
        createdAt: new Date(),
        updatedAt: new Date(),
        schemaVersion: 1,
      }))
    ),
  ]);

  await db.collection("roomBlocks").createIndex(
    { roomId: 1, dateKey: 1 },
    { unique: true, partialFilterExpression: { active: true } }
  );
  await db.collection("idempotencyKeys").createIndex({ key: 1 }, { unique: true });
  await client.close();

  fs.writeFileSync(
    path.join(root, ".tmp-isolated-reservation-calendar.json"),
    JSON.stringify(
      {
        uri,
        dbName,
        secret,
        cookie,
        port,
        pendingId: pendingId.toString(),
        confirmedId: confirmedId.toString(),
        deluxeId: deluxeId.toString(),
      },
      null,
      2
    )
  );
}

const nextBin = path.join(root, "node_modules", ".bin", "next");
const child = spawn(nextBin, ["dev", "--port", port], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    MONGODB_URI: uri,
    MONGODB_DB_NAME: dbName,
    MONGODB_ROOMS_COLLECTION: "rooms",
    INVENTORY_V2: "false",
    INVENTORY_V2_PRODUCTION_CUTOVER: "",
    RIVERWOOD_ISOLATED_TEST_AUTH: "1",
    RIVERWOOD_ISOLATED_TEST_AUTH_SECRET: secret,
    NEXT_PUBLIC_E2E_MEDIA_FIXTURES: "1",
    RIVERWOOD_REQUIRE_ISOLATED_DB: "1",
    NOTIFICATION_PROVIDER: process.env.NOTIFICATION_PROVIDER || "fake",
    RESEND_API_KEY: "",
    WHATSAPP_ACCESS_TOKEN: "",
    NODE_ENV: "development",
  },
});

let shuttingDown = false;
const shutdown = async (code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (child.exitCode === null && child.signalCode === null) {
    child.kill("SIGTERM");
    const forceKill = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }, 4000);
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
    clearTimeout(forceKill);
  }
  await replSet.stop();
  fs.rmSync(path.join(root, ".tmp-isolated-reservation-calendar.json"), { force: true });
  process.exit(code);
};

process.on("SIGINT", () => {
  void shutdown(0);
});
process.on("SIGTERM", () => {
  void shutdown(0);
});
child.on("exit", (code) => {
  void shutdown(code ?? 0);
});
