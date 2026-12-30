#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient, ObjectId } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const nextBin = path.join(root, "node_modules", ".bin", "next");

function assertIsolated(name) {
  if (!name.startsWith("riverwood_test_")) {
    throw new Error(`Refusing non-isolated database: ${name}`);
  }
}

async function freePort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
    server.on("error", reject);
  });
}

async function waitFor(url, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status >= 400) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function withNext(env, fn) {
  const port = await freePort();
  const child = spawn(nextBin, ["dev", "--port", String(port)], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      ...env,
      NODE_ENV: "development",
      RIVERWOOD_REQUIRE_ISOLATED_DB: "1",
      INVENTORY_V2: "false",
      PUBLIC_BOOKING_V2: "false",
      PUBLIC_RATE_PLANS: "false",
      NOTIFICATION_PROVIDER: "fake",
    },
  });

  try {
    await waitFor(`http://localhost:${port}/admin/login`, 180_000);
    return await fn(port, () => "");
  } finally {
    child.kill("SIGTERM");
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
    if (child.exitCode === null) child.kill("SIGKILL");
  }
}

async function seedRoom(uri, dbName) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  await client.db(dbName).collection("rooms").insertOne({
    _id: new ObjectId(),
    name: "Deluxe Double Room",
    slug: "deluxe-double-room",
    description: "Synthetic isolated sitemap room.",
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
  });
  await client.close();
}

const results = [];

{
  const dbName = `riverwood_test_phase15b_sitemap_normal_${Date.now()}`;
  assertIsolated(dbName);
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  const uri = replSet.getUri();
  await seedRoom(uri, dbName);
  try {
    await withNext({ MONGODB_URI: uri, MONGODB_DB_NAME: dbName }, async (port) => {
      const response = await fetch(`http://localhost:${port}/sitemap.xml`);
      const body = await response.text();
      if (response.status !== 200) {
        throw new Error(`Normal sitemap expected 200, got ${response.status}`);
      }
      if (!body.includes("/rooms/deluxe-double-room")) {
        throw new Error("Normal sitemap omitted the published room URL.");
      }
      results.push({ case: "normal", status: response.status, roomUrl: true });
    });
  } finally {
    await replSet.stop();
  }
}

{
  const dbName = `riverwood_test_phase15b_sitemap_empty_${Date.now()}`;
  assertIsolated(dbName);
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  const uri = replSet.getUri();
  try {
    await withNext({ MONGODB_URI: uri, MONGODB_DB_NAME: dbName }, async (port) => {
      const response = await fetch(`http://localhost:${port}/sitemap.xml`);
      const body = await response.text();
      if (response.status !== 200) {
        throw new Error(`Empty sitemap expected 200, got ${response.status}`);
      }
      if (body.includes("/rooms/deluxe-double-room")) {
        throw new Error("Empty sitemap unexpectedly included a room URL.");
      }
      if (!body.includes("/rooms")) {
        throw new Error("Empty sitemap omitted the static rooms listing URL.");
      }
      results.push({ case: "empty", status: response.status, roomUrl: false });
    });
  } finally {
    await replSet.stop();
  }
}

{
  const dbName = `riverwood_test_phase15b_sitemap_down_${Date.now()}`;
  assertIsolated(dbName);
  await withNext(
    {
      MONGODB_URI: "mongodb://127.0.0.1:1",
      MONGODB_DB_NAME: dbName,
    },
    async (port, getOutput) => {
      const response = await fetch(`http://localhost:${port}/sitemap.xml`);
      const body = await response.text();
      const output = getOutput();
      const observed =
        response.status >= 500 ||
        /Sitemap room lookup failed|Sitemap room lookup timed out|server selection/i.test(`${body}\n${output}`);
      if (response.status === 200 && !body.includes("/rooms/deluxe-double-room") && !observed) {
        throw new Error("Unavailable database silently returned a sitemap without room URLs or an observable error.");
      }
      if (!observed) {
        throw new Error(`Unavailable database did not produce an observable sitemap error. Status ${response.status}`);
      }
      results.push({ case: "unavailable", status: response.status, observed: true });
    }
  );
}

console.log(JSON.stringify({ ok: true, results }, null, 2));
