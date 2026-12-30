#!/usr/bin/env node
/**
 * Safe, idempotent Phase 16 property configuration seed script.
 * Applies confirmed bookingSettings, 4 room types (LKR base rates), 11 physical roomUnits,
 * and the Entire Villa configuration WITHOUT touching bookings, roomBlocks, or inventoryNights.
 *
 * Defaults to --dry-run (no DB writes).
 * Pass --apply to write. On non-test databases, --apply requires PHASE16_SEED_CONFIRM=approved.
 *
 * Usage:
 *   node scripts/seed-phase16-property-config.mjs [--dry-run] [--apply] [--uri <uri>] [--db <dbName>] [--approve-mapping] [--write-mapping <path>]
 */
import fs from "node:fs";
import { MongoClient } from "mongodb";

function parseArgs(argv) {
  const args = {
    dryRun: true,
    approveMapping: false,
    writeMapping: "",
    uri: process.env.MONGODB_URI || "",
    db: process.env.MONGODB_DB_NAME || process.env.MONGODB_DB || "",
  };

  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--apply") args.dryRun = false;
    else if (token === "--dry-run") args.dryRun = true;
    else if (token === "--approve-mapping") args.approveMapping = true;
    else if (token === "--write-mapping") args.writeMapping = argv[++i] || "";
    else if (token === "--uri") args.uri = argv[++i] || "";
    else if (token === "--db") args.db = argv[++i] || "";
  }

  if (!args.db && args.uri) {
    try {
      args.db = new URL(args.uri).pathname.replace(/^\//, "");
    } catch {
      // Ignore malformed URI; MongoClient will throw on connect.
    }
  }

  return args;
}

const ROOM_SPECS = [
  {
    name: "Deluxe Room",
    slug: "deluxe-room",
    pricePerNight: 5574,
    promoPricePerNight: 5018,
    currency: "LKR",
    maxGuests: 2,
    bedrooms: 1,
    bathrooms: 1,
    sizeSqm: 18,
    bedType: "1 large double bed",
    amenities: ["Balcony", "High floor", "Free WiFi", "Air conditioning"],
    units: ["DLX-101", "DLX-102", "DLX-103"],
  },
  {
    name: "Standard Double Room",
    slug: "standard-double-room",
    pricePerNight: 6585,
    currency: "LKR",
    maxGuests: 2,
    bedrooms: 1,
    bathrooms: 1,
    sizeSqm: 25,
    bedType: "1 large double bed",
    amenities: ["Balcony", "River view", "High floor", "Free WiFi", "Air conditioning"],
    units: ["STD-201", "STD-202"],
  },
  {
    name: "Double Room with Balcony",
    slug: "double-room-with-balcony",
    pricePerNight: 7095,
    currency: "LKR",
    maxGuests: 2,
    bedrooms: 1,
    bathrooms: 1,
    sizeSqm: 24,
    bedType: "1 large double bed",
    amenities: ["Balcony", "River view", "High floor", "Free WiFi", "Air conditioning"],
    units: ["DBL-301", "DBL-302", "DBL-303"],
  },
  {
    name: "King Room with Balcony",
    slug: "king-room-with-balcony",
    pricePerNight: 6018,
    currency: "LKR",
    maxGuests: 2,
    bedrooms: 1,
    bathrooms: 1,
    sizeSqm: 25,
    bedType: "1 large double bed",
    amenities: ["Balcony", "High floor", "Free WiFi", "Air conditioning"],
    units: ["KNG-401", "KNG-402", "KNG-403"],
  },
];

function buildSettingsPatch(now, approveMapping) {
  return {
    confirmationMode: "manual",
    pendingHoldEnabled: true,
    pendingHoldDurationHours: 24,
    pendingHoldExtendable: true,
    autoExpirePending: true,
    multiRoomEnabled: true,
    entireVillaEnabled: false,
    minStayNights: 1,
    maxStayNights: 30,
    allowSameDayBooking: true,
    reservationLeadTimeHours: 0,
    propertyTimezone: "Asia/Colombo",
    checkInTime: "13:00",
    checkOutTime: "11:00",
    baseCurrency: "LKR",
    supportedCurrencies: ["LKR", "USD"],
    paymentMethods: ["pay_at_property", "bank_transfer"],
    depositEnabled: false,
    depositPercent: 0,
    taxPercent: 0,
    serviceChargePercent: 0,
    childPolicy: {
      childAgeMax: 11,
      infantAgeMax: 2,
      childrenCountTowardMaxGuests: true,
      infantsCountTowardMaxGuests: false,
    },
    cancellationPolicy: {
      summary: "Flexible: free cancellation until 24 hours before check-in (e.g., before 18:00 the day prior); 1st night penalty thereafter.",
      freeCancelHours: 24,
      penaltyPercent: 100,
    },
    notifications: {
      emailGuestOnCreate: false,
      emailGuestOnConfirm: false,
      emailGuestOnCancel: false,
      whatsappAdminOnCreate: false,
    },
    ...(approveMapping
      ? {
          physicalMappingApproved: true,
          physicalMappingApprovedAt: now,
          physicalMappingApprovedBy: "phase16-seed",
        }
      : {
          physicalMappingApproved: false,
        }),
    updatedAt: now,
  };
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.uri) {
    console.error("MONGODB_URI (or --uri) is required.");
    process.exit(1);
  }
  if (!args.db) {
    console.error("Database name is required via MONGODB_DB_NAME, MONGODB_DB, --db, or URI path.");
    process.exit(1);
  }

  const isTestDb = args.db.startsWith("riverwood_test_");
  if (!args.dryRun && !isTestDb && process.env.PHASE16_SEED_CONFIRM !== "approved") {
    console.error(
      `Refusing --apply on non-test database "${args.db}". Set PHASE16_SEED_CONFIRM=approved after owner sign-off.`
    );
    process.exit(1);
  }

  const roomsCollectionName = process.env.MONGODB_ROOMS_COLLECTION || "rooms";
  const client = new MongoClient(args.uri);
  await client.connect();

  try {
    const db = client.db(args.db);
    const now = new Date();
    const roomsCol = db.collection(roomsCollectionName);
    const unitsCol = db.collection("roomUnits");
    const settingsCol = db.collection("bookingSettings");
    const villaCol = db.collection("villaConfigurations");

    const existingRooms = await roomsCol.find({}).toArray();
    const roomSummary = [];
    const roomTypeToUnitId = {};
    const allUnitIds = [];

    for (const spec of ROOM_SPECS) {
      const match = existingRooms.find(
        (r) =>
          r.slug === spec.slug ||
          (typeof r.name === "string" && r.name.trim().toLowerCase() === spec.name.toLowerCase())
      );

      let roomTypeId = match?._id;
      if (!args.dryRun) {
        if (match) {
          await roomsCol.updateOne(
            { _id: match._id },
            {
              $set: {
                name: spec.name,
                slug: spec.slug,
                pricePerNight: spec.pricePerNight,
                currency: spec.currency,
                maxGuests: spec.maxGuests,
                bedrooms: spec.bedrooms,
                bathrooms: spec.bathrooms,
                isAvailable: true,
                updatedAt: now,
              },
            }
          );
        } else {
          const inserted = await roomsCol.insertOne({
            name: spec.name,
            slug: spec.slug,
            pricePerNight: spec.pricePerNight,
            currency: spec.currency,
            maxGuests: spec.maxGuests,
            bedrooms: spec.bedrooms,
            bathrooms: spec.bathrooms,
            amenities: spec.amenities,
            isAvailable: true,
            createdAt: now,
            updatedAt: now,
          });
          roomTypeId = inserted.insertedId;
        }
      }

      const unitIdsForRoom = [];
      for (const roomNumber of spec.units) {
        const normalizedRoomNumber = roomNumber.trim().toLowerCase();
        const existingUnit = await unitsCol.findOne({ normalizedRoomNumber });
        let unitId = existingUnit?._id;

        if (!args.dryRun && roomTypeId) {
          if (existingUnit) {
            await unitsCol.updateOne(
              { _id: existingUnit._id },
              {
                $set: {
                  roomTypeId,
                  roomNumber,
                  normalizedRoomNumber,
                  operationalStatus: "in_service",
                  updatedAt: now,
                },
              }
            );
          } else {
            const insertedUnit = await unitsCol.insertOne({
              roomTypeId,
              roomNumber,
              normalizedRoomNumber,
              operationalStatus: "in_service",
              createdAt: now,
              updatedAt: now,
              schemaVersion: 1,
            });
            unitId = insertedUnit.insertedId;
          }
        }

        if (unitId) {
          unitIdsForRoom.push(String(unitId));
          allUnitIds.push(unitId);
        }
      }

      if (roomTypeId && unitIdsForRoom.length > 0) {
        roomTypeToUnitId[String(roomTypeId)] = unitIdsForRoom;
      }

      roomSummary.push({
        name: spec.name,
        slug: spec.slug,
        action: match ? "update" : "insert",
        pricePerNightLKR: spec.pricePerNight,
        units: spec.units,
      });
    }

    if (!args.dryRun) {
      const settingsPatch = buildSettingsPatch(now, args.approveMapping);
      await settingsCol.updateOne(
        { _id: "default" },
        {
          $set: settingsPatch,
          $setOnInsert: {
            _id: "default",
            exchangeRates: [],
            inventoryMigrationReconciled: false,
            featureFlags: { inventoryV2Ready: false },
            schemaVersion: 1,
            createdAt: now,
          },
        },
        { upsert: true }
      );

      await villaCol.updateOne(
        { _id: "default" },
        {
          $set: {
            name: "Riverwood Villa (Entire Property)",
            includedUnitIds: allUnitIds,
            enabled: false,
            updatedAt: now,
          },
          $setOnInsert: {
            _id: "default",
            createdAt: now,
            schemaVersion: 1,
          },
        },
        { upsert: true }
      );

      if (args.writeMapping) {
        fs.writeFileSync(args.writeMapping, JSON.stringify({ roomTypeToUnitId }, null, 2));
      }
    }

    console.log(
      JSON.stringify(
        {
          dryRun: args.dryRun,
          database: args.db,
          physicalMappingApproved: args.approveMapping,
          rooms: roomSummary,
          totalPhysicalUnits: ROOM_SPECS.reduce((sum, r) => sum + r.units.length, 0),
          ...(args.writeMapping && !args.dryRun ? { mappingFileWritten: args.writeMapping } : {}),
        },
        null,
        2
      )
    );
  } finally {
    await client.close(true);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
