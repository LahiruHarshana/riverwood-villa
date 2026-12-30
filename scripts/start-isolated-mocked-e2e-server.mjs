#!/usr/bin/env node
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = process.env.PLAYWRIGHT_PORT || "3015";
const dbName = `riverwood_test_mocked_e2e_${Date.now()}`;

if (!dbName.startsWith("riverwood_test_")) {
  throw new Error("Refusing to start mocked e2e server with an unsafe database name.");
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
  await db.collection("rooms").insertMany([
    {
      _id: new ObjectId(),
      name: "Deluxe Double Room",
      slug: "deluxe-double-room",
      description: "Synthetic mocked e2e room.",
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
      sortOrder: 1,
      createdAt: new Date(),
    },
  ]);
  await client.close();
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
    RIVERWOOD_REQUIRE_ISOLATED_DB: "1",
    NOTIFICATION_PROVIDER: "fake",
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
