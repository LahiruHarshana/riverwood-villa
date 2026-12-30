#!/usr/bin/env node
import { createHmac, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = process.env.PLAYWRIGHT_RESERVATIONS_PORT || "3014";
const dbName = `riverwood_test_reservations_${Date.now()}`;
const secret = process.env.RIVERWOOD_ISOLATED_TEST_AUTH_SECRET || randomBytes(24).toString("hex");
const cookie = `isolated-test.${createHmac("sha256", secret).update("riverwood-isolated-admin").digest("hex")}`;

if (!dbName.startsWith("riverwood_test_")) {
  throw new Error("Refusing to start isolated reservations server with an unsafe database name.");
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
  const pendingId = new ObjectId();
  const confirmedId = new ObjectId();
  const conflictId = new ObjectId();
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
    taxPercent: 0,
    serviceChargePercent: 0,
    childPolicy: { childAgeMax: null, infantAgeMax: null, childrenCountTowardMaxGuests: true },
    physicalMappingApproved: false,
    inventoryMigrationReconciled: false,
    featureFlags: { inventoryV2Ready: false },
    schemaVersion: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.collection("rooms").insertOne({
    _id: deluxeId,
    name: "Deluxe Double Room",
    slug: "deluxe-double-room",
    description: "Synthetic isolated reservation test room.",
    pricePerNight: 100,
    currency: "USD",
    maxGuests: 4,
    isAvailable: true,
    status: "active",
    createdAt: new Date(),
  });
  await db.collection("bookings").insertMany([
    {
      _id: pendingId,
      bookingReference: "RW-ISO-PENDING",
      roomId: deluxeId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "Amaya Perera",
      guestEmail: "amaya.perera@example.test",
      guestPhone: "+94770000001",
      checkIn: new Date("2026-09-10T00:00:00.000Z"),
      checkOut: new Date("2026-09-13T00:00:00.000Z"),
      guests: 2,
      specialRequests: "",
      status: "pending",
      total: 300,
      currency: "USD",
      pricingSnapshot: { total: 300, currency: "USD" },
      version: 0,
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    },
    {
      _id: confirmedId,
      bookingReference: "RW-ISO-CONF",
      roomId: deluxeId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "Jordan Smith",
      guestEmail: "jordan@example.test",
      guestPhone: "+94770000002",
      checkIn: new Date("2026-09-20T00:00:00.000Z"),
      checkOut: new Date("2026-09-22T00:00:00.000Z"),
      guests: 2,
      status: "confirmed",
      total: 200,
      currency: "USD",
      version: 0,
      createdAt: new Date("2026-09-02T00:00:00.000Z"),
    },
    {
      _id: conflictId,
      bookingReference: "RW-ISO-CONFLICT",
      roomId: deluxeId.toString(),
      roomName: "Deluxe Double Room",
      guestName: "Conflict Guest",
      guestEmail: "conflict@example.test",
      guestPhone: "+94770000003",
      checkIn: new Date("2026-09-14T00:00:00.000Z"),
      checkOut: new Date("2026-09-16T00:00:00.000Z"),
      guests: 2,
      status: "confirmed",
      total: 200,
      currency: "USD",
      version: 0,
      createdAt: new Date("2026-09-03T00:00:00.000Z"),
    },
  ]);
  await db.collection("roomBlocks").insertMany([
    ...["2026-09-10", "2026-09-11", "2026-09-12"].map((dateKey) => ({
      roomId: deluxeId.toString(),
      bookingId: pendingId.toString(),
      dateKey,
      active: true,
      status: "pending",
    })),
    ...["2026-09-20", "2026-09-21"].map((dateKey) => ({
      roomId: deluxeId.toString(),
      bookingId: confirmedId.toString(),
      dateKey,
      active: true,
      status: "confirmed",
    })),
    ...["2026-09-14", "2026-09-15"].map((dateKey) => ({
      roomId: deluxeId.toString(),
      bookingId: conflictId.toString(),
      dateKey,
      active: true,
      status: "confirmed",
    })),
  ]);
  await db.collection("roomBlocks").createIndex(
    { roomId: 1, dateKey: 1 },
    { unique: true, partialFilterExpression: { active: true } }
  );
  await db.collection("idempotencyKeys").createIndex({ key: 1 }, { unique: true });
  await client.close();

  const statePath = path.join(root, ".tmp-isolated-reservations.json");
  fs.writeFileSync(
    statePath,
    JSON.stringify(
      {
        uri,
        dbName,
        secret,
        cookie,
        port,
        pendingId: pendingId.toString(),
        confirmedId: confirmedId.toString(),
        conflictId: conflictId.toString(),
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
  fs.rmSync(path.join(root, ".tmp-isolated-reservations.json"), { force: true });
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
