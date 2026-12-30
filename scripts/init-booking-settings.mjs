#!/usr/bin/env node
/**
 * Idempotent bookingSettings initializer.
 * Refuses non-test DB names unless --allow-app-db (still prefer staging only).
 *
 *   node scripts/init-booking-settings.mjs --uri <uri> --db riverwood_test_inventory_settings
 */

import { MongoClient } from "mongodb";

function parseArgs(argv) {
  const args = { uri: process.env.MONGODB_TEST_URI || "", db: "", allowAppDb: false };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--uri") args.uri = argv[++i];
    else if (a === "--db") args.db = argv[++i];
    else if (a === "--allow-app-db") args.allowAppDb = true;
  }
  return args;
}

const defaults = {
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
  childPolicy: {
    childAgeMax: null,
    infantAgeMax: null,
    childrenCountTowardMaxGuests: true,
  },
  physicalMappingApproved: false,
  inventoryMigrationReconciled: false,
  featureFlags: { inventoryV2Ready: false },
  schemaVersion: 1,
};

async function main() {
  const args = parseArgs(process.argv);
  if (!args.uri || !args.db) throw new Error("--uri and --db are required");
  if (!args.db.startsWith("riverwood_test_inventory_") && !args.allowAppDb) {
    throw new Error("Refusing non-test database. Use riverwood_test_inventory_* prefix.");
  }

  const client = new MongoClient(args.uri);
  await client.connect();
  const db = client.db(args.db);
  if (db.databaseName !== args.db) throw new Error("DB name mismatch");

  const now = new Date();
  const result = await db.collection("bookingSettings").updateOne(
    { _id: "default" },
    { $setOnInsert: { ...defaults, createdAt: now, updatedAt: now } },
    { upsert: true }
  );

  console.log(
    JSON.stringify(
      {
        database: args.db,
        upserted: Boolean(result.upsertedCount),
        matched: result.matchedCount,
      },
      null,
      2
    )
  );
  await client.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
