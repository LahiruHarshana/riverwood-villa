#!/usr/bin/env node
/**
 * Unified production-safe MongoDB index setup & verification script.
 * Covers: Inventory V2, Reservations/Payments/Notifications, Calendar, Rate Plans, Dynamic Pricing.
 *
 * Defaults to --dry-run (read-only verification).
 * Pass --apply to create indexes. On non-test databases, --apply requires
 * PRODUCTION_INDEX_SETUP_CONFIRM=approved (or INVENTORY_INDEX_SETUP_CONFIRM=approved).
 *
 * Usage:
 *   node scripts/production-indexes-setup.mjs [--dry-run] [--apply] [--uri <uri>] [--db <dbName>]
 */
import { MongoClient } from "mongodb";

const INVENTORY_NIGHTS_UNIQUE_NAME = "uniq_active_unitId_dateKey";

function parseArgs(argv) {
  const args = {
    dryRun: true,
    uri: process.env.MONGODB_URI || "",
    db: process.env.MONGODB_DB_NAME || process.env.MONGODB_DB || "",
  };

  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--apply") args.dryRun = false;
    else if (token === "--dry-run") args.dryRun = true;
    else if (token === "--uri") args.uri = argv[++i] || "";
    else if (token === "--db") args.db = argv[++i] || "";
  }

  if (!args.db && args.uri) {
    try {
      args.db = new URL(args.uri).pathname.replace(/^\//, "");
    } catch {
      // Ignore malformed URI here; MongoClient will surface connection error if invalid.
    }
  }

  return args;
}

function getIndexPlan() {
  return [
    // 1. Inventory V2
    {
      group: "inventoryV2",
      collection: "inventoryNights",
      key: { unitId: 1, dateKey: 1 },
      options: {
        unique: true,
        name: INVENTORY_NIGHTS_UNIQUE_NAME,
        partialFilterExpression: { active: true },
      },
      criticalUnique: true,
    },
    { group: "inventoryV2", collection: "inventoryNights", key: { dateKey: 1, active: 1, roomTypeId: 1 }, options: {} },
    { group: "inventoryV2", collection: "inventoryNights", key: { reservationId: 1, active: 1 }, options: {} },
    { group: "inventoryV2", collection: "inventoryNights", key: { holdExpiresAt: 1, active: 1, allocationType: 1 }, options: {} },
    { group: "inventoryV2", collection: "inventoryNights", key: { allocationType: 1, dateKey: 1, active: 1 }, options: {} },
    { group: "inventoryV2", collection: "inventoryNights", key: { blockId: 1 }, options: {} },
    {
      group: "inventoryV2",
      collection: "roomUnits",
      key: { normalizedRoomNumber: 1 },
      options: { unique: true, name: "uniq_roomUnits_normalizedRoomNumber" },
      criticalUnique: true,
    },
    { group: "inventoryV2", collection: "roomUnits", key: { roomTypeId: 1, operationalStatus: 1 }, options: {} },
    { group: "inventoryV2", collection: "reservationItems", key: { bookingId: 1 }, options: {} },
    { group: "inventoryV2", collection: "reservationItems", key: { roomTypeId: 1 }, options: {} },
    { group: "inventoryV2", collection: "reservationEvents", key: { bookingId: 1, createdAt: -1 }, options: {} },
    { group: "inventoryV2", collection: "villaConfigurations", key: { enabled: 1 }, options: {} },
    {
      group: "inventoryV2",
      collection: "idempotencyKeys",
      key: { key: 1 },
      options: { unique: true, name: "uniq_idempotencyKeys_key" },
      criticalUnique: true,
    },
    { group: "inventoryV2", collection: "idempotencyKeys", key: { expiresAt: 1 }, options: {} },

    // 2. Reservations, Payments & Notification Outbox
    { group: "reservations", collection: "bookings", key: { bookingReference: 1 }, options: { sparse: true, name: "idx_bookings_reference" } },
    { group: "reservations", collection: "bookings", key: { source: 1, createdAt: -1 }, options: { name: "idx_bookings_source_created" } },
    { group: "reservations", collection: "bookings", key: { checkOut: 1, status: 1 }, options: { name: "idx_bookings_checkout_status" } },
    { group: "reservations", collection: "bookings", key: { status: 1, checkIn: 1, checkOut: 1 }, options: { name: "idx_bookings_timeline_range" } },
    { group: "reservations", collection: "bookings", key: { guestEmail: 1 }, options: { sparse: true, name: "idx_bookings_guest_email" } },
    {
      group: "reservations",
      collection: "reservationEvents",
      key: { idempotencyKey: 1 },
      options: { unique: true, sparse: true, name: "uniq_reservationEvents_idempotency" },
      criticalUnique: true,
    },
    { group: "reservations", collection: "payments", key: { bookingId: 1, recordedAt: -1 }, options: { name: "idx_payments_booking" } },
    {
      group: "reservations",
      collection: "payments",
      key: { reference: 1 },
      options: { unique: true, sparse: true, name: "uniq_payments_reference" },
      criticalUnique: true,
    },
    {
      group: "reservations",
      collection: "payments",
      key: { idempotencyKey: 1 },
      options: { unique: true, sparse: true, name: "uniq_payments_idempotency" },
      criticalUnique: true,
    },
    {
      group: "reservations",
      collection: "payments",
      key: { reversesPaymentId: 1 },
      options: { unique: true, sparse: true, name: "uniq_payments_reversal" },
      criticalUnique: true,
    },
    { group: "reservations", collection: "notificationOutbox", key: { bookingId: 1, createdAt: -1 }, options: { name: "idx_notificationOutbox_booking" } },
    {
      group: "reservations",
      collection: "notificationOutbox",
      key: { idempotencyKey: 1 },
      options: { unique: true, sparse: true, name: "uniq_notificationOutbox_idempotency" },
      criticalUnique: true,
    },

    // 3. Calendar & Restrictions
    {
      group: "calendar",
      collection: "restrictions",
      key: { roomTypeId: 1, villaConfigurationId: 1, ratePlanId: 1, startDate: 1, endDate: 1, lifecycleStatus: 1 },
      options: { name: "idx_restrictions_scope_dates" },
    },
    { group: "calendar", collection: "restrictions", key: { lifecycleStatus: 1, updatedAt: -1 }, options: {} },
    { group: "calendar", collection: "restrictionEvents", key: { restrictionId: 1, createdAt: -1 }, options: {} },
    {
      group: "calendar",
      collection: "calendarBatches",
      key: { idempotencyKey: 1 },
      options: { unique: true, sparse: true, name: "uniq_calendarBatches_idempotencyKey" },
      criticalUnique: true,
    },
    { group: "calendar", collection: "calendarEvents", key: { createdAt: -1 }, options: {} },
    { group: "calendar", collection: "calendarEvents", key: { dateKey: 1, createdAt: -1 }, options: {} },

    // 4. Rate Plans
    {
      group: "ratePlans",
      collection: "ratePlans",
      key: { normalizedCode: 1 },
      options: { unique: true, name: "uniq_ratePlans_normalizedCode" },
      criticalUnique: true,
    },
    { group: "ratePlans", collection: "ratePlans", key: { lifecycleStatus: 1, displayOrder: 1, updatedAt: -1 }, options: {} },
    { group: "ratePlans", collection: "ratePlans", key: { applicableRoomTypeIds: 1, lifecycleStatus: 1 }, options: {} },
    { group: "ratePlans", collection: "ratePlans", key: { parentRatePlanId: 1 }, options: {} },
    { group: "ratePlans", collection: "ratePlans", key: { updatedAt: -1 }, options: {} },
    { group: "ratePlans", collection: "ratePlans", key: { appliesToEntireVilla: 1, villaConfigurationId: 1 }, options: {} },
    { group: "ratePlans", collection: "ratePlanEvents", key: { ratePlanId: 1, createdAt: -1 }, options: {} },

    // 5. Dynamic Pricing
    {
      group: "dynamicPricing",
      collection: "seasonalRates",
      key: { normalizedCode: 1 },
      options: { unique: true, name: "uniq_seasonalRates_normalizedCode" },
      criticalUnique: true,
    },
    { group: "dynamicPricing", collection: "seasonalRates", key: { lifecycleStatus: 1, startDate: 1, endDate: 1, priority: -1 }, options: {} },
    { group: "dynamicPricing", collection: "seasonalRates", key: { applicableRoomTypeIds: 1, lifecycleStatus: 1 }, options: {} },
    { group: "dynamicPricing", collection: "seasonalRateEvents", key: { seasonalRateId: 1, createdAt: -1 }, options: {} },
    {
      group: "dynamicPricing",
      collection: "dailyRates",
      key: { roomTypeId: 1, villaConfigurationId: 1, ratePlanId: 1, dateKey: 1 },
      options: { unique: true, name: "uniq_dailyRates_target_plan_date" },
      criticalUnique: true,
    },
    { group: "dynamicPricing", collection: "dailyRates", key: { dateKey: 1, ratePlanId: 1 }, options: {} },
    { group: "dynamicPricing", collection: "dailyRateEvents", key: { createdAt: -1 }, options: {} },
    { group: "dynamicPricing", collection: "weekendPricing", key: { version: 1 }, options: {} },
    { group: "dynamicPricing", collection: "weekendPricingEvents", key: { createdAt: -1 }, options: {} },
    {
      group: "dynamicPricing",
      collection: "occupancyRules",
      key: { roomTypeId: 1, villaConfigurationId: 1, ratePlanId: 1 },
      options: { unique: true, name: "uniq_occupancyRules_target_plan" },
      criticalUnique: true,
    },
    { group: "dynamicPricing", collection: "occupancyRuleEvents", key: { occupancyRuleId: 1, createdAt: -1 }, options: {} },
  ];
}

function sameKey(a, b) {
  const entriesA = Object.entries(a || {});
  const entriesB = Object.entries(b || {});
  if (entriesA.length !== entriesB.length) return false;
  return entriesA.every(([k, v], i) => entriesB[i]?.[0] === k && entriesB[i]?.[1] === v);
}

async function verifyCriticalIndexes(db, plan) {
  const critical = plan.filter((item) => item.criticalUnique);
  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );
  const indexesByCollection = new Map();
  const missing = [];

  for (const item of critical) {
    if (!existingCollections.has(item.collection)) {
      missing.push(`${item.collection}.${item.options.name}`);
      continue;
    }
    if (!indexesByCollection.has(item.collection)) {
      indexesByCollection.set(item.collection, await db.collection(item.collection).indexes());
    }
    const colIndexes = indexesByCollection.get(item.collection);
    const match = colIndexes.find(
      (idx) =>
        (item.options.name && idx.name === item.options.name) ||
        (sameKey(idx.key, item.key) && Boolean(idx.unique))
    );
    if (!match || !match.unique) {
      missing.push(`${item.collection}.${item.options.name}`);
      continue;
    }
    if (item.options.name === INVENTORY_NIGHTS_UNIQUE_NAME) {
      if (!sameKey(match.key, { unitId: 1, dateKey: 1 }) || match.partialFilterExpression?.active !== true) {
        missing.push(`${item.collection}.${INVENTORY_NIGHTS_UNIQUE_NAME}:partialFilter`);
      }
    }
  }

  return {
    ok: missing.length === 0,
    checkedCriticalCount: critical.length,
    missing,
  };
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.uri) {
    console.error("MONGODB_URI (or --uri) is required.");
    process.exit(1);
  }
  if (!args.db) {
    console.error("Target database name is required via MONGODB_DB_NAME, MONGODB_DB, --db, or URI path.");
    process.exit(1);
  }

  const isTestDb = args.db.startsWith("riverwood_test_");
  const confirmed =
    process.env.PRODUCTION_INDEX_SETUP_CONFIRM === "approved" ||
    process.env.INVENTORY_INDEX_SETUP_CONFIRM === "approved";

  if (!args.dryRun && !isTestDb && !confirmed) {
    console.error(
      `Refusing --apply on non-test database "${args.db}". Set PRODUCTION_INDEX_SETUP_CONFIRM=approved (or INVENTORY_INDEX_SETUP_CONFIRM=approved) after owner Checkpoint B sign-off.`
    );
    process.exit(1);
  }

  const plan = getIndexPlan();
  const client = new MongoClient(args.uri);
  await client.connect();

  try {
    const db = client.db(args.db);
    if (args.dryRun) {
      const verification = await verifyCriticalIndexes(db, plan);
      console.log(
        JSON.stringify(
          {
            dryRun: true,
            database: args.db,
            plannedIndexes: plan.length,
            verification,
          },
          null,
          2
        )
      );
      process.exitCode = 0;
      return;
    }

    for (const item of plan) {
      await db.collection(item.collection).createIndex(item.key, item.options);
    }

    const verification = await verifyCriticalIndexes(db, plan);
    console.log(
      JSON.stringify(
        {
          dryRun: false,
          database: args.db,
          appliedIndexes: plan.length,
          verification,
        },
        null,
        2
      )
    );
    process.exitCode = verification.ok ? 0 : 1;
  } finally {
    await client.close(true);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
