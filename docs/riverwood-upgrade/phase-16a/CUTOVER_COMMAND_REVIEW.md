# Phase 16A cutover command review

Reviewed against the current repository on 26 December 2026. No production command was run.

Operators:

- **Owner** authorizes production access and commercial values.
- **Database operator** runs backup, restore, indexes and migration.
- **Application operator** controls deploy, environment flags and monitoring.
- **Staff admin** records mappings and settings in the admin UI after authorization.

A command that can read or write production is marked. Isolated rehearsal commands are marked isolated.

## Safety findings that affect every later step

1. `scripts/inventory-migration-dry-run.mjs` defaults to dry-run, but `--apply` writes `inventoryNights`. `--allow-app-db` plus a production URI can write production.
2. The dry-run `orphans` array is never populated. A missing booking still exits 0.
3. Dry-run does not detect two legacy blocks mapping to the same unit-night. `--apply` can then upsert, keep one night, exit 0, and leave block count higher than night count.
4. Mapping input is one unit id per room type. An array is treated as ambiguous. Multi-unit listings cannot be migrated by this script as written.
5. `npm run inventory:migrate:dry-run` does not pass `--uri`, `--db` or `--mapping` and fails with `--db is required`.
6. `scripts/inventory-indexes-setup.mjs` writes indexes. Database `riverwood-villa` is refused unless `INVENTORY_INDEX_SETUP_CONFIRM=approved`. On the isolated replica set the script created the indexes and then hung on close. Verify indexes independently.
7. There is no production setup script for reservation, calendar, rate-plan or dynamic-pricing indexes. Those helpers create indexes only on `riverwood_test_*` databases.
8. Admin mapping approval never sets `bookingSettings.physicalMappingApproved` to `true`. Settings save preserves the current value. Isolated tests set the flag directly in the database.
9. Admin readiness calls `evaluateInventoryV2Readiness` with `migrationReconciled: false` hardcoded. `productionActivationReady` is hardcoded `false`.
10. When `INVENTORY_V2` is on, public booking, manual booking and reservation status changes write `inventoryNights` and do not dual-write `roomBlocks`.
11. `runPendingHoldExpiration` exists, but no route or scheduler calls it.
12. The repository has no backup or restore script. Backup is owner-operated `mongodump` / `mongorestore`.

## Commands

### 1. Owner-operated production backup

| | |
| --- | --- |
| Command | `mongodump --uri "$MONGODB_URI" --db riverwood-villa --out <backup-dir>` including at least `rooms`, `bookings`, `roomBlocks`, `analytics`, `roomUnits`, `bookingSettings` |
| Prerequisites | Owner checkpoint A signed. Production URI held by the database operator. Flags remain off. |
| Expected output | Dump directory with BSON for each collection and a timestamp. |
| Failure | Auth error, empty dump, missing collection, or dump taken after writes started. Stop. |
| Operator | Database operator, after owner authorization |
| Production data | **Reads production.** Does not write application collections. |

There is no repository wrapper for this command.

### 2. Restore onto an isolated copy

| | |
| --- | --- |
| Command | `mongorestore --uri "$RESTORE_URI" --nsFrom "riverwood-villa.*" --nsTo "riverwood_test_inventory_restore.*" <backup-dir>` |
| Prerequisites | Backup completed. Restore target name starts with `riverwood_test_inventory_`. Restore URI is not the production cluster application database. |
| Expected output | Restored collection counts equal backup counts. |
| Failure | Count mismatch, restore into `riverwood-villa`, or restore onto the live application database. Stop. |
| Operator | Database operator |
| Production data | **Reads the production backup.** Writes only the isolated restore target. |

Phase 16A rehearsed the same count check with synthetic JSON dump/restore. See `BACKUP_MIGRATION_REHEARSAL.md`.

### 3. Isolated synthetic rehearsal

| | |
| --- | --- |
| Command | `node scripts/phase16a-isolated-preflight.mjs` |
| Prerequisites | Local Node dependencies installed. No production URI required. |
| Expected output | Exit 0. Matching backup/restore counts. Happy-path 3 blocks / 3 nights. Stop cases for missing, ambiguous, orphan and conflict. |
| Failure | Non-zero exit, count mismatch, or a stop case that does not stop. |
| Operator | Application operator during preflight |
| Production data | Isolated only. Does not read `MONGODB_URI`. |

### 4. Phase 15 migration rehearsal

| | |
| --- | --- |
| Command | `npm run test:phase15:migration` |
| Prerequisites | Isolated memory replica set. |
| Expected output | Dry-run exit 0, apply exit 0, 2 blocks and 2 nights. |
| Failure | Non-zero exit or count mismatch. |
| Operator | Application operator |
| Production data | Isolated only. |

This older rehearsal does not cover backup/restore or the orphan/conflict gaps.

### 5. Inventory index setup

| | |
| --- | --- |
| Command | `MONGODB_URI=... MONGODB_DB=... npm run inventory:indexes:setup` |
| Prerequisites | Checkpoint A complete. For production, checkpoint B signed and `INVENTORY_INDEX_SETUP_CONFIRM=approved`. |
| Expected output | `Applying V2 inventory indexes on <db>...` then `{"ok": true, "missing": []}`. |
| Failure | Missing URI, refused production name, `ok: false`, or process hang after `Applying...`. Verify indexes independently before continuing. |
| Operator | Database operator |
| Production data | **Writes production indexes** when pointed at `riverwood-villa` with the confirm flag. Isolated names write only the isolated database. |

Read-only verification: `GET /api/admin/inventory-indexes`. That route still calls `ensureMongoIndexes()`, which can create legacy booking/room/block indexes on the connected database.

### 6. Rate-plan index setup

| | |
| --- | --- |
| Command | `MONGODB_URI=... MONGODB_DB_NAME=riverwood_test_... node scripts/rate-plan-indexes-setup.mjs` |
| Prerequisites | Isolated `riverwood_test_*` database. |
| Expected output | `Rate plan indexes ensured on <db>`. |
| Failure | Non-test database name. Exit 1. |
| Operator | Database operator |
| Production data | Isolated only. **Cannot create production rate-plan indexes.** A later production procedure is still required. |

### 7. Booking settings initializer

| | |
| --- | --- |
| Command | `node scripts/init-booking-settings.mjs --uri <uri> --db <db>` |
| Prerequisites | Isolated `riverwood_test_inventory_*` name, or `--allow-app-db` after owner authorization. |
| Expected output | JSON with `database`, `upserted`, `matched`. Inserts defaults only when `_id: default` is absent. |
| Failure | Missing args, refused database name, or unexpected overwrite. The script uses `$setOnInsert` and does not fill blank owner values. |
| Operator | Database operator |
| Production data | **Writes `bookingSettings` on production** if `--allow-app-db` and a production URI/database are used. Defaults leave mapping, hold duration, tax and bank fields unset or false. |

### 8. Mapping report, validate and approve

| | |
| --- | --- |
| Command | Admin UI `/admin/rooms/mapping`, `GET/PATCH /api/admin/inventory-mapping`, `POST /api/admin/inventory-mapping/validate` |
| Prerequisites | Real room numbers from the owner. Checkpoint C signed before approval. |
| Expected output | Each listing has proposed units. Approval refused when units are missing, archived or conflicting. |
| Failure | Invented numbers, duplicate unit assignment, orphan bookings, or approval while `physicalMappingApproved` stays false. |
| Operator | Staff admin records the map. Owner approves. |
| Production data | **Reads and writes production** `rooms` and may set `physicalMappingApproved` to `false`. Current code never sets that flag to `true`. |

### 9. Migration dry-run on the restored copy

| | |
| --- | --- |
| Command | `node scripts/inventory-migration-dry-run.mjs --uri <restore-uri> --db riverwood_test_inventory_restore --mapping ./mapping.json --dry-run` |
| Prerequisites | Restore counts match. Mapping file uses owner-approved unit ids. Unique inventory indexes verified on the restored copy. |
| Expected output | Exit 0. `matched` equals active legacy blocks. `missingRoomType`, `missingUnit`, `ambiguous`, `conflicts` empty. Then extra reconciliation must also show orphans 0 and conflicts 0. |
| Failure | Exit 1 or 2. Any missing, ambiguous, orphan or conflict. Dry-run exit 0 is not sufficient by itself. |
| Operator | Database operator |
| Production data | Restored-copy dry-run **reads the restored production copy**. It must not use `--apply`. If `--uri` is omitted, the script falls back to `MONGODB_TEST_URI` or `MONGODB_URI` and can **read production**. |

Do not use `npm run inventory:migrate:dry-run` without the required arguments.

### 10. Migration apply

| | |
| --- | --- |
| Command | Same as dry-run, with `--apply` |
| Prerequisites | Checkpoint D signed. Clean dry-run plus extra reconciliation. Unique indexes present. |
| Expected output | Exit 0. Active `inventoryNights` count equals active legacy `roomBlocks`. Each migrated night keeps the original reservation id. |
| Failure | Exit 2, conflict array, or night count lower than block count. The isolated conflict case applied with exit 0 and collapsed 4 blocks to 3 nights. Stop. |
| Operator | Database operator |
| Production data | **Writes `inventoryNights`.** Isolated apply writes the restored copy. `--allow-app-db --apply` against `riverwood-villa` **writes production**. |

### 11. Readiness page

| | |
| --- | --- |
| Command | Admin `/admin/rooms/readiness` and `GET /api/admin/inventory-readiness` |
| Prerequisites | Admin session. |
| Expected output | Indicators for units, mapping, indexes, orphans and conflicts. Production activation remains not ready. |
| Failure | Treating `needs_review` or `unverified` as ready. |
| Operator | Application operator and owner |
| Production data | **Reads production** when the admin app is pointed at production. Does not enable flags. |

### 12. Inventory V2 flag

| | |
| --- | --- |
| Command | Set `INVENTORY_V2=true` and `INVENTORY_V2_PRODUCTION_CUTOVER=approved` only after checkpoint E |
| Prerequisites | Indexes verified, settings present, mapping approved, migration reconciled, transactions available. |
| Expected output | New allocations write `inventoryNights`. |
| Failure | Enabling the flag while readiness blockers remain. Current `isInventoryV2Enabled()` reads only `INVENTORY_V2` and does not itself enforce the cutover flag. |
| Operator | Application operator |
| Production data | Changes runtime authority for production bookings. |

### 13. Public V2 booking and rate-plan sales

| | |
| --- | --- |
| Command | Set `PUBLIC_BOOKING_V2=true` and later `PUBLIC_RATE_PLANS=true` only after checkpoint F |
| Prerequisites | Owner commercial values signed. Inventory V2 already approved. |
| Expected output | Public search/quote/book uses V2. Rate-plan sales remain off until separately enabled. |
| Failure | Enabling public sales while rates, tax, deposit, cancellation, child ages, FX, bank details or hold duration are blank. |
| Operator | Application operator |
| Production data | Changes public production booking behaviour. |

### 14. Commands that must stay unused during preflight and cutover prep

| Command | Why | Production data |
| --- | --- | --- |
| `npm run seed:rooms` | Loads `.env` / `.env.local` and upserts room listings. | **Can write production rooms.** |
| `npm run build` / `npm start` with production env | Sitemap and pages read the configured database. | **Can read production.** |
| `npm run dev` with production env | Admin and public routes use `MONGODB_URI`. Default database name is `riverwood-villa`. | **Can read and write production.** |
| Direct Mongo updates that set `physicalMappingApproved: true` | No approved application path currently sets this flag. | **Writes production settings.** Requires a later approved procedure. |

## Isolated commands confirmed during Phase 16A

- Migration refused database `riverwood-villa` without `--allow-app-db`.
- Index setup refused database `riverwood-villa` without `INVENTORY_INDEX_SETUP_CONFIRM=approved`.
- `npm run inventory:migrate:dry-run` failed because `--db` is required.
