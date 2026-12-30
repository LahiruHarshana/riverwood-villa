# Phase 15 inventory and financial reconciliation

Configurations were reconciled separately. Legacy `roomBlocks` and V2 `inventoryNights` were compared only as migration evidence. They were never added together as sellable capacity.

## Configuration A — legacy `roomBlocks`

- Active blocks are unique per room and night
- Checkout date is excluded
- Historical booking total remains 300
- Historical payment ledger is unknown; paid amount is null
- `majorToMinor(100.005, "USD")` rounds to 10001
- FX conversion throws when the rate is missing
- USD 100.00 at rate 300 becomes LKR 3,000,000 minor units
- Historical total stays unchanged after conversion edits

## Configuration B — admin operations, Inventory V2 off

- Overlapping manual booking on the same legacy room is rejected
- Idempotent replay returns the same booking
- Notes append
- Stale guest edits are rejected
- Conflicting date change rolls back and leaves original nights intact
- Browser request-to-book on the isolated B server created a pending booking with total 200 and unique active blocks

## Configuration C — Inventory V2

- Concurrent last-unit booking: one success, one conflict
- Villa stay occupies every included unit-night
- Competing room stay is rejected
- Multi-room conflict leaves no partial allocation
- Cancelled allocations are released
- Pending holds expire and release nights
- Playwright confirmed no duplicate active `unitId:dateKey` pairs

## Payments

- Recording a payment does not change the quoted snapshot
- Reversal restores ledger totals
- Config B desktop recorded a USD 50 deposit against a USD 200 quote; paid USD 50, balance USD 150
- Confirmation does not imply payment

## Migration rehearsal

Isolated database `riverwood_test_inventory_phase15_migration_*`:

- Dry-run matched 2, would insert 2, conflicts 0
- Apply matched 2
- Legacy active blocks: 2
- V2 active nights: 2
- Counts match as migration evidence only

See `MIGRATION_REHEARSAL.json`.
