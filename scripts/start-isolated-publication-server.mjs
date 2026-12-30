#!/usr/bin/env node
import { createHmac, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = process.env.PLAYWRIGHT_PUBLICATION_PORT || "3010";
const dbName = `riverwood_test_publication_${Date.now()}`;
const secret = process.env.RIVERWOOD_ISOLATED_TEST_AUTH_SECRET || randomBytes(24).toString("hex");
const cookie = `isolated-test.${createHmac("sha256", secret).update("riverwood-isolated-admin").digest("hex")}`;

if (!dbName.startsWith("riverwood_test_")) {
  throw new Error("Refusing to start isolated publication server with an unsafe database name.");
}

const replSet = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: "wiredTiger" },
});
const uri = replSet.getUri();

{
  const { MongoClient } = await import("mongodb");
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);
  await Promise.all([
    db.collection("roomUnits").createIndex({ normalizedRoomNumber: 1 }, { unique: true }),
    db.collection("roomUnits").createIndex({ roomTypeId: 1, operationalStatus: 1 }),
    db.collection("inventoryNights").createIndex(
      { unitId: 1, dateKey: 1 },
      { unique: true, name: "uniq_active_unitId_dateKey", partialFilterExpression: { active: true } }
    ),
    db.collection("inventoryNights").createIndex({ dateKey: 1, active: 1, roomTypeId: 1 }),
    db.collection("reservationItems").createIndex({ bookingId: 1 }),
    db.collection("reservationEvents").createIndex({ bookingId: 1, createdAt: -1 }),
    db.collection("villaConfigurations").createIndex({ enabled: 1 }),
    db.collection("idempotencyKeys").createIndex({ key: 1 }, { unique: true }),
  ]);
  await client.close();
}

const statePath = path.join(root, ".tmp-isolated-e2e.json");
fs.writeFileSync(
  statePath,
  JSON.stringify({ uri, dbName, secret, cookie, port }, null, 2)
);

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
