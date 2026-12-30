# Inventory Migration Runbook

## Stages (conceptual)

A Legacy authoritative → B Owner mapping file → C Dry-run backfill → D Reconcile → E Controlled cutover freeze → F Switch readers/writers together → G Keep `roomBlocks` history; do not drop old unique index in this phase.

**After multi-unit V2 bookings exist, disabling the flag is not a safe rollback.**

## Commands

```bash
# Dry-run (default)
node scripts/inventory-migration-dry-run.mjs \
  --uri "$MONGODB_TEST_URI" \
  --db riverwood_test_inventory_migrate \
  --mapping ./path/to/mapping.json

# Apply only against isolated test DBs
node scripts/inventory-migration-dry-run.mjs \
  --uri "$MONGODB_TEST_URI" \
  --db riverwood_test_inventory_migrate \
  --mapping ./path/to/mapping.json \
  --apply
```

Mapping format:

```json
{ "roomTypeToUnitId": { "<roomTypeObjectId>": "<unitObjectId>" } }
```

Do **not** invent production room numbers. Exit code `2` on critical conflicts.

## Settings init (isolated)

```bash
node scripts/init-booking-settings.mjs --uri "$MONGODB_TEST_URI" --db riverwood_test_inventory_settings
```