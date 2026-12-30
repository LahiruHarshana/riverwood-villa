#!/usr/bin/env node
import { createHmac, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = process.env.PLAYWRIGHT_PAYMENTS_PORT || "3020";
const dbName = `riverwood_test_payments_${Date.now()}`;
const secret = process.env.RIVERWOOD_ISOLATED_TEST_AUTH_SECRET || randomBytes(24).toString("hex");
const cookie = `isolated-test.${createHmac("sha256", secret).update("riverwood-isolated-admin").digest("hex")}`;

if (!dbName.startsWith("riverwood_test_")) {
  throw new Error("Refusing to start isolated payments server with an unsafe database name.");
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
  const payableDesktopId = new ObjectId();
  const payableMobileId = new ObjectId();
  const failedDesktopNotificationId = new ObjectId();
  const failedMobileNotificationId = new ObjectId();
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
    notifications: {
      emailGuestOnCreate: true,
      emailGuestOnConfirm: true,
      emailGuestOnCancel: true,
      whatsappAdminOnCreate: false,
    },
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
    description: "Synthetic isolated payment test room.",
    pricePerNight: 100,
    currency: "USD",
    maxGuests: 4,
    isAvailable: true,
    status: "active",
    createdAt: new Date(),
  });
  const bookingSeed = (id, reference, checkIn, checkOut) => ({
    _id: id,
    bookingReference: reference,
    roomId: deluxeId.toString(),
    roomName: "Deluxe Double Room",
    guestName: "Ledger Guest",
    guestEmail: "ledger.guest@example.test",
    guestPhone: "+94770000021",
    checkIn: new Date(`${checkIn}T00:00:00.000Z`),
    checkOut: new Date(`${checkOut}T00:00:00.000Z`),
    guests: 2,
    status: "confirmed",
    total: 300,
    currency: "USD",
    pricingSnapshot: { total: 300, currency: "USD", immutable: true },
    version: 0,
    createdAt: new Date("2026-11-01T00:00:00.000Z"),
  });
  await db.collection("bookings").insertMany([
    bookingSeed(payableDesktopId, "RW-ISO-PAY-D", "2026-11-10", "2026-11-13"),
    bookingSeed(payableMobileId, "RW-ISO-PAY-M", "2026-11-16", "2026-11-19"),
  ]);
  const failedSeed = (id, bookingId) => ({
    _id: id,
    bookingId,
    event: "staff_confirmation",
    channel: "email",
    template: "guest_confirmation",
    status: "failed",
    attempts: 1,
    maxAttempts: 3,
    providerId: null,
    providerStatusCode: 502,
    errorSummary: "Fake email provider rejected the request.",
    idempotencyKey: `${bookingId.toString()}:staff_confirmation:email:guest_confirmation`,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastAttemptAt: new Date(),
  });
  await db.collection("notificationOutbox").insertMany([
    failedSeed(failedDesktopNotificationId, payableDesktopId),
    failedSeed(failedMobileNotificationId, payableMobileId),
  ]);
  await client.close();

  fs.writeFileSync(
    path.join(root, ".tmp-isolated-payments.json"),
    JSON.stringify(
      {
        uri,
        dbName,
        secret,
        cookie,
        port,
        payableDesktopId: payableDesktopId.toString(),
        payableMobileId: payableMobileId.toString(),
        failedDesktopNotificationId: failedDesktopNotificationId.toString(),
        failedMobileNotificationId: failedMobileNotificationId.toString(),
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
    PUBLIC_BOOKING_V2: "false",
    PUBLIC_RATE_PLANS: "false",
    RIVERWOOD_ISOLATED_TEST_AUTH: "1",
    RIVERWOOD_ISOLATED_TEST_AUTH_SECRET: secret,
    NOTIFICATION_PROVIDER: "fake",
    NOTIFICATION_FAKE_OUTCOME: "success",
    NEXT_PUBLIC_E2E_MEDIA_FIXTURES: "1",
    RIVERWOOD_REQUIRE_ISOLATED_DB: "1",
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
  fs.rmSync(path.join(root, ".tmp-isolated-payments.json"), { force: true });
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
