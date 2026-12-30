#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const dbName = `riverwood_test_phase15_build_${Date.now()}`;
const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
const uri = replSet.getUri();
{
  const { MongoClient, ObjectId } = await import("mongodb");
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  await client.db(dbName).collection("rooms").insertOne({
    _id: new ObjectId(),
    name: "Deluxe Double Room",
    slug: "deluxe-double-room",
    description: "Synthetic isolated build room.",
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
  await client.db(dbName).command({ ping: 1 });
  await client.close();
}
const buildEnv = {
  ...process.env,
  MONGODB_URI: uri,
  MONGODB_DB_NAME: dbName,
  RIVERWOOD_REQUIRE_ISOLATED_DB: "1",
  INVENTORY_V2: "false",
  PUBLIC_BOOKING_V2: "false",
  PUBLIC_RATE_PLANS: "false",
  NOTIFICATION_PROVIDER: "fake",
  RESEND_API_KEY: "",
  WHATSAPP_ACCESS_TOKEN: "",
};

function runBuild() {
  return spawnSync("npm", ["run", "build"], {
    stdio: "inherit",
    env: buildEnv,
  });
}

let result = runBuild();
if (result.status !== 0) {
  console.error("Isolated build first attempt failed; retrying once.");
  result = runBuild();
}

if (result.status === 0) {
  const { spawn } = await import("node:child_process");
  const { createServer } = await import("node:net");
  const port = await new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const chosen = typeof address === "object" && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolve(chosen)));
    });
    server.on("error", reject);
  });
  const { fileURLToPath } = await import("node:url");
  const nextBin = fileURLToPath(new URL("../node_modules/.bin/next", import.meta.url));
  const child = spawn(nextBin, ["start", "--port", String(port)], {
    stdio: "inherit",
    env: { ...buildEnv, NODE_ENV: "production" },
  });
  try {
    const started = Date.now();
    let sitemapBody = "";
    let sitemapStatus = 0;
    while (Date.now() - started < 60_000) {
      try {
        const response = await fetch(`http://localhost:${port}/sitemap.xml`);
        sitemapStatus = response.status;
        sitemapBody = await response.text();
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    if (sitemapStatus !== 200 || !sitemapBody.includes("/rooms/deluxe-double-room")) {
      console.error("Isolated build sitemap check failed.", { sitemapStatus, snippet: sitemapBody.slice(0, 400) });
      result = { status: 1 };
    }
  } finally {
    child.kill("SIGTERM");
  }
}

await replSet.stop();
process.exit(result.status ?? 1);
