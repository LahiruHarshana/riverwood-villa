#!/usr/bin/env node
import { createHmac, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = process.env.PLAYWRIGHT_CALENDAR_PORT || "3013";
const dbName = `riverwood_test_calendar_${Date.now()}`;
const secret = process.env.RIVERWOOD_ISOLATED_TEST_AUTH_SECRET || randomBytes(24).toString("hex");
const cookie = `isolated-test.${createHmac("sha256", secret).update("riverwood-isolated-admin").digest("hex")}`;

if (!dbName.startsWith("riverwood_test_")) {
  throw new Error("Refusing to start isolated calendar server with an unsafe database name.");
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
  const unitC = new ObjectId();
  await Promise.all([
    db.collection("ratePlans").createIndex({ normalizedCode: 1 }, { unique: true, name: "uniq_ratePlans_normalizedCode" }),
    db.collection("dailyRates").createIndex(
      { roomTypeId: 1, villaConfigurationId: 1, ratePlanId: 1, dateKey: 1 },
      { unique: true, name: "uniq_dailyRates_target_plan_date" }
    ),
    db.collection("bookingSettings").insertOne({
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
      taxPercent: 0,
      serviceChargePercent: 0,
      childPolicy: { childAgeMax: null, infantAgeMax: null, childrenCountTowardMaxGuests: true },
      physicalMappingApproved: false,
      inventoryMigrationReconciled: false,
      featureFlags: { inventoryV2Ready: false },
      schemaVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    db.collection("rooms").insertMany([
      {
        _id: deluxeId,
        name: "Deluxe River View Double Room",
        slug: "deluxe-river-view-double-room",
        description: "Synthetic isolated calendar test room. Not a production listing.",
        pricePerNight: 100,
        currency: "USD",
        maxGuests: 6,
        bedrooms: 1,
        bathrooms: 1,
        amenities: ["Wi-Fi"],
        images: [],
        isAvailable: true,
        status: "active",
        lifecycleStatus: "published",
        sortOrder: 1,
        createdAt: new Date(),
      },
      {
        _id: familyId,
        name: "Family Room",
        slug: "family-room",
        description: "Synthetic isolated calendar family room.",
        pricePerNight: 140,
        currency: "USD",
        maxGuests: 4,
        bedrooms: 2,
        bathrooms: 1,
        amenities: ["Wi-Fi"],
        images: [],
        isAvailable: true,
        status: "active",
        lifecycleStatus: "published",
        sortOrder: 2,
        createdAt: new Date(),
      },
    ]),
    db.collection("roomUnits").insertMany([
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
      {
        _id: unitC,
        roomTypeId: familyId,
        roomNumber: "F1",
        normalizedRoomNumber: "f1",
        operationalStatus: "out_of_service",
        version: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]),
    db.collection("villaConfigurations").insertOne({
      name: "Entire Villa",
      publicDisplayName: "Entire Villa",
      enabled: false,
      includedUnitIds: [],
      excludedUnitIds: [],
      maxGuests: 10,
      configurationVersion: 1,
      mappingApproved: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    db.collection("roomBlocks").insertOne({
      roomId: deluxeId.toString(),
      dateKey: "2026-08-12",
      active: true,
      reason: "Synthetic legacy block",
    }),
    db.collection("inventoryNights").insertOne({
      unitId: unitA,
      roomTypeId: deluxeId,
      dateKey: "2026-08-18",
      allocationType: "maintenance",
      active: true,
      source: "isolated-calendar-fixture",
      createdAt: new Date(),
      updatedAt: new Date(),
      schemaVersion: 1,
    }),
    db.collection("bookings").insertOne({
      guestName: "Historical Guest",
      totalPrice: 300,
      pricePerNight: 100,
      nights: 3,
      status: "confirmed",
      createdAt: new Date("2025-01-01"),
    }),
  ]);
  await client.close();
}

const statePath = path.join(root, ".tmp-isolated-calendar.json");
fs.writeFileSync(statePath, JSON.stringify({ uri, dbName, secret, cookie, port }, null, 2));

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
  fs.rmSync(statePath, { force: true });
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
