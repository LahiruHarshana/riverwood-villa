# Phase 16A backup, restore and migration rehearsal

The rehearsal used synthetic isolated data on an in-memory replica set. Production was not connected, dumped, restored or migrated.

Command:

```bash
node scripts/phase16a-isolated-preflight.mjs
```

Machine-readable output: `BACKUP_MIGRATION_REHEARSAL.json`.

## Backup and restore counts

Synthetic source collections were exported to JSON and restored into a second isolated database.

| Collection | Source | Restored |
| --- | --- | --- |
| rooms | 2 | 2 |
| bookings | 2 | 2 |
| roomBlocks | 3 | 3 |
| analytics | 1 | 1 |
| roomUnits | 2 | 2 |
| bookingSettings | 1 | 1 |

Counts matched.

## Index creation on the restored copy

`scripts/inventory-indexes-setup.mjs` printed `Applying V2 inventory indexes...` and then hung until the rehearsal timeout. Independent verification found `uniq_active_unitId_dateKey` and the unique `roomUnits.normalizedRoomNumber` index present.

Operators must verify indexes with a read-only check after setup. A hung setup process is neither automatic success nor automatic failure.

## Happy-path migration on the restored copy

Complete one-unit mapping for both synthetic listings.

| Check | Result |
| --- | --- |
| Dry-run exit | 0 |
| Matched | 3 |
| Would insert | 3 |
| Missing room type | 0 |
| Missing unit | 0 |
| Ambiguous | 0 |
| Dry-run orphans field | 0, and the field is unused by the script |
| Dry-run conflicts | 0 |
| Extra reconciliation stop | no |
| Apply exit | 0 |
| Legacy active blocks | 3 |
| V2 active nights | 3 |

The two counts are equal as migration evidence only. They are not added together as sellable capacity.

## Stop conditions

Stop the cutover if any of these counts is greater than zero:

- missing room type or missing unit
- ambiguous mapping
- orphan block, meaning the block room type is missing or the booking id is missing
- conflicting allocations, meaning two active legacy blocks map to the same unit-night, or an existing active night belongs to another reservation

Also stop if, after apply, active `inventoryNights` do not equal active legacy `roomBlocks`, or if a migrated night does not keep the original reservation id.

### Missing mapping

One listing was omitted from the mapping file.

- Dry-run exit: 2
- Missing room type: 1
- Extra reconciliation stop: yes

### Ambiguous mapping

One listing was mapped to two unit ids.

- Dry-run exit: 2
- Ambiguous rows: 2
- Extra reconciliation stop: yes

### Orphan allocation

A block was inserted for a booking id that does not exist.

- Dry-run exit: **0**
- Dry-run orphans field: **[]**
- Extra reconciliation orphans: 1 (`missing_booking`)
- Extra reconciliation stop: yes

The current dry-run script does not stop on this orphan. Operators must run the extra reconciliation and stop.

### Conflicting allocations

Two active blocks for the same listing and night were mapped to one unit.

- Dry-run exit: **0**
- Dry-run conflicts: **[]**
- Extra reconciliation conflicts: 1
- Apply was then forced in isolation only to observe current script behaviour
- Apply exit: **0**
- Apply conflicts: **[]**
- Legacy active blocks: 4
- V2 active nights: 3

The unique index kept one night. The second block was silently skipped. Operators must stop before apply when extra reconciliation reports a conflict, and must stop after apply if night count is lower than block count.

## Production backup procedure still required later

1. Owner signs checkpoint A.
2. Database operator dumps production collections.
3. Restore onto `riverwood_test_inventory_*`.
4. Compare collection counts.
5. Run dry-run and extra reconciliation on the restored copy only.
6. Do not apply to production until checkpoint D.

Phase 16A did not perform steps 1 to 6 against production.
