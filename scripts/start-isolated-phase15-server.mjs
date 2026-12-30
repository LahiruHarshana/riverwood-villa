#!/usr/bin/env node
import { createHmac, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const config = (process.env.PHASE15_CONFIG || "A").toUpperCase();
const port = process.env.PLAYWRIGHT_PHASE15_PORT || "3021";
const dbName = `riverwood_test_phase15_${config.toLowerCase()}_${Date.now()}`;
const secret = process.env.RIVERWOOD_ISOLATED_TEST_AUTH_SECRET || randomBytes(24).toString("hex");
const cookie = `isolated-test.${createHmac("sha256", secret).update("riverwood-isolated-admin").digest("hex")}`;

if (!["A", "B", "C", "D"].includes(config)) {
  throw new Error(`Unknown Phase 15 configuration: ${config}`);
}
if (!dbName.startsWith("riverwood_test_")) {
  throw new Error("Refusing to start Phase 15 server with an unsafe database name.");
}

const flags = {
  A: { INVENTORY_V2: "false", PUBLIC_BOOKING_V2: "false", PUBLIC_RATE_PLANS: "false" },
  B: { INVENTORY_V2: "false", PUBLIC_BOOKING_V2: "false", PUBLIC_RATE_PLANS: "false" },
  C: { INVENTORY_V2: "true", PUBLIC_BOOKING_V2: "false", PUBLIC_RATE_PLANS: "false" },
  D: { INVENTORY_V2: "false", PUBLIC_BOOKING_V2: "true", PUBLIC_RATE_PLANS: "false" },
}[config];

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
  const gardenId = new ObjectId();
  const unitA = new ObjectId();
  const unitB = new ObjectId();
  const pendingId = new ObjectId();
  const confirmedId = new ObjectId();
  const failedNotificationId = new ObjectId();

  await db.collection("bookingSettings").insertOne({
    _id: "default",
    confirmationMode: "manual",
    pendingHoldEnabled: true,
    pendingHoldDurationHours: null,
    pendingHoldExtendable: true,
    autoExpirePending: false,
    multiRoomEnabled: true,
    entireVillaEnabled: config === "C",
    minStayNights: 1,
    maxStayNights: 30,
    allowSameDayBooking: true,
    reservationLeadTimeHours: 0,
    propertyTimezone: "Asia/Colombo",
    checkInTime: null,
    checkOutTime: null,
    baseCurrency: "USD",
    supportedCurrencies: ["USD", "LKR"],
    exchangeRates: [],
    paymentMethods: ["pay_at_property", "bank_transfer"],
    depositEnabled: false,
    depositPercent: null,
    taxPercent: null,
    serviceChargePercent: null,
    childPolicy: { childAgeMax: null, infantAgeMax: null, childrenCountTowardMaxGuests: true },
    notifications: {
      emailGuestOnCreate: true,
      emailGuestOnConfirm: true,
      emailGuestOnCancel: true,
      whatsappAdminOnCreate: false,
    },
    physicalMappingApproved: config === "C",
    inventoryMigrationReconciled: config === "C",
    featureFlags: { inventoryV2Ready: config === "C" },
    schemaVersion: 1,
    version: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  await db.collection("rooms").insertMany([
    {
      _id: deluxeId,
      name: "Deluxe Double Room",
      slug: "deluxe-double-room",
      description: "Synthetic Phase 15 deluxe room.",
      shortDescription: "Riverside double",
      pricePerNight: 100,
      currency: "USD",
      maxGuests: 3,
      bedrooms: 1,
      bathrooms: 1,
      amenities: [],
      images: [],
      isAvailable: true,
      status: "active",
      lifecycleStatus: "published",
      sortOrder: 1,
      createdAt: new Date(),
      ...(config === "C"
        ? {
            inventoryMapping: {
              proposedUnitIds: [unitA],
              approvalStatus: "approved",
              mappingVersion: 1,
              updatedAt: new Date(),
            },
          }
        : {}),
    },
    {
      _id: gardenId,
      name: "Garden Family Room",
      slug: "garden-family-room",
      description: "Synthetic Phase 15 garden room.",
      shortDescription: "Garden family",
      pricePerNight: 140,
      currency: "USD",
      maxGuests: 4,
      bedrooms: 2,
      bathrooms: 1,
      amenities: [],
      images: [],
      isAvailable: true,
      status: "active",
      lifecycleStatus: "published",
      sortOrder: 2,
      createdAt: new Date(),
      ...(config === "C"
        ? {
            inventoryMapping: {
              proposedUnitIds: [unitB],
              approvalStatus: "approved",
              mappingVersion: 1,
              updatedAt: new Date(),
            },
          }
        : {}),
    },
  ]);

  if (config === "C") {
    await db.collection("roomUnits").insertMany([
      {
        _id: unitA,
        roomTypeId: deluxeId,
        roomNumber: "QA-01",
        normalizedRoomNumber: "qa-01",
        operationalStatus: "in_service",
        lifecycleStatus: "active",
        version: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        _id: unitB,
        roomTypeId: gardenId,
        roomNumber: "QA-02",
        normalizedRoomNumber: "qa-02",
        operationalStatus: "in_service",
        lifecycleStatus: "active",
        version: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    await db.collection("villaConfigurations").insertOne({
      _id: "default",
      name: "Riverwood Villa",
      includedUnitIds: [unitA, unitB],
      excludedUnitIds: [],
      enabled: true,
      mappingApproved: true,
      configurationVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  await db.collection("bookings").insertMany([
    {
      _id: pendingId,
      bookingReference: `RW-P15-${config}-PEND`,
      roomId: deluxeId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "Phase Fifteen Guest",
      guestEmail: "phase15.guest@example.test",
      guestPhone: "+94770000031",
      checkIn: new Date("2027-01-05T00:00:00.000Z"),
      checkOut: new Date("2027-01-08T00:00:00.000Z"),
      guests: 2,
      status: "pending",
      total: 300,
      currency: "USD",
      pricingSnapshot: { total: 300, currency: "USD", immutable: true },
      version: 0,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
    },
    {
      _id: confirmedId,
      bookingReference: `RW-P15-${config}-CONF`,
      roomId: deluxeId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "Historical Guest",
      guestEmail: "historical.guest@example.test",
      guestPhone: "+94770000032",
      checkIn: new Date("2027-01-10T00:00:00.000Z"),
      checkOut: new Date("2027-01-12T00:00:00.000Z"),
      guests: 2,
      status: "confirmed",
      total: 200,
      currency: "USD",
      pricingSnapshot: { total: 200, currency: "USD", immutable: true },
      version: 0,
      createdAt: new Date("2026-12-02T00:00:00.000Z"),
    },
  ]);

  if (config !== "C") {
    await db.collection("roomBlocks").insertMany([
      ...["2027-01-05", "2027-01-06", "2027-01-07"].map((dateKey) => ({
        roomId: deluxeId.toString(),
        bookingId: pendingId.toString(),
        dateKey,
        active: true,
        status: "pending",
      })),
      ...["2027-01-10", "2027-01-11"].map((dateKey) => ({
        roomId: deluxeId.toString(),
        bookingId: confirmedId.toString(),
        dateKey,
        active: true,
        status: "confirmed",
      })),
    ]);
  } else {
    await db.collection("inventoryNights").insertMany([
      ...["2027-01-05", "2027-01-06", "2027-01-07"].map((dateKey) => ({
        unitId: unitA,
        roomTypeId: deluxeId,
        dateKey,
        allocationType: "pending_hold",
        reservationId: pendingId,
        status: "pending",
        active: true,
      })),
      ...["2027-01-10", "2027-01-11"].map((dateKey) => ({
        unitId: unitA,
        roomTypeId: deluxeId,
        dateKey,
        allocationType: "reservation",
        reservationId: confirmedId,
        status: "confirmed",
        active: true,
      })),
    ]);
  }

  await db.collection("notificationOutbox").insertOne({
    _id: failedNotificationId,
    bookingId: pendingId,
    event: "booking_request",
    channel: "email",
    template: "guest_booking_request",
    status: "failed",
    attempts: 1,
    maxAttempts: 3,
    providerId: null,
    providerStatusCode: 502,
    errorSummary: "Fake email provider rejected the request.",
    idempotencyKey: `${pendingId.toString()}:booking_request:email:guest_booking_request`,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastAttemptAt: new Date(),
  });

  await db.collection("roomBlocks").createIndex(
    { roomId: 1, dateKey: 1 },
    { unique: true, partialFilterExpression: { active: true } }
  );
  if (config === "C") {
    await db.collection("inventoryNights").createIndex(
      { unitId: 1, dateKey: 1 },
      { unique: true, name: "uniq_active_unitId_dateKey", partialFilterExpression: { active: true } }
    );
    await db.collection("roomUnits").createIndex({ normalizedRoomNumber: 1 }, { unique: true });
  }
  await client.close();

  fs.writeFileSync(
    path.join(root, ".tmp-isolated-phase15.json"),
    JSON.stringify(
      {
        uri,
        dbName,
        secret,
        cookie,
        port,
        config,
        flags,
        deluxeId: deluxeId.toString(),
        gardenId: gardenId.toString(),
        unitA: unitA.toString(),
        unitB: unitB.toString(),
        pendingId: pendingId.toString(),
        confirmedId: confirmedId.toString(),
        failedNotificationId: failedNotificationId.toString(),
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
    INVENTORY_V2: flags.INVENTORY_V2,
    INVENTORY_V2_PRODUCTION_CUTOVER: "",
    PUBLIC_BOOKING_V2: flags.PUBLIC_BOOKING_V2,
    PUBLIC_RATE_PLANS: flags.PUBLIC_RATE_PLANS,
    RIVERWOOD_ISOLATED_TEST_AUTH: "1",
    RIVERWOOD_ISOLATED_TEST_AUTH_SECRET: secret,
    RIVERWOOD_REQUIRE_ISOLATED_DB: "1",
    NOTIFICATION_PROVIDER: "fake",
    NOTIFICATION_FAKE_OUTCOME: "success",
    RESEND_API_KEY: "",
    WHATSAPP_ACCESS_TOKEN: "",
    NEXT_PUBLIC_E2E_MEDIA_FIXTURES: "1",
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
  fs.rmSync(path.join(root, ".tmp-isolated-phase15.json"), { force: true });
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
