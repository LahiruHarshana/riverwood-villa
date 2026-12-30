# Phase 16B command contracts

These contracts apply to isolated databases. Production commands remain unauthorized.

## Dry-run

```bash
node scripts/inventory-migration-dry-run.mjs --uri <uri> --db riverwood_test_inventory_<name> --mapping ./mapping.json --dry-run
```

Exit 0 only when every active legacy block has a complete, unambiguous mapping, a real booking, and no duplicate or conflicting unit-night.

Exit 2 when any of these are present:

- missing mapping
- ambiguous mapping
- orphan block
- missing booking reference
- duplicate unit-night
- conflicting allocation
- count mismatch

Dry-run writes nothing.

## Apply

```bash
node scripts/inventory-migration-dry-run.mjs --uri <uri> --db riverwood_test_inventory_<name> --mapping ./mapping.json --apply
```

Apply validates the complete proposed mapping and reconciliation before any write. A conflict leaves `roomBlocks` and `inventoryNights` unchanged.

Writes run in a transaction. After apply, the command verifies:

- active `inventoryNights` count equals active `roomBlocks` count
- each migrated night keeps the original booking id, unit id and date

A mismatch aborts the transaction and returns exit 2.

Retry is idempotent when existing nights already match the same booking, unit and date. A later conflict still returns exit 2 and does not hide the extra block.

`--interrupt-after` is allowed only on `riverwood_test_inventory_*` databases. An interrupted apply returns exit 3 and rolls back.

## Index setup

```bash
MONGODB_URI=... MONGODB_DB=riverwood_test_inventory_<name> npm run inventory:indexes:setup
```

The script creates indexes sequentially and closes the client with force so the process can exit. Isolated rehearsal must invoke it without blocking the parent event loop of an in-memory replica set.

Production database `riverwood-villa` remains refused unless `INVENTORY_INDEX_SETUP_CONFIRM=approved`. Phase 16B did not set that flag.
