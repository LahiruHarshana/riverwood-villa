# Phase 15 migration rehearsal

The rehearsal ran only against an isolated in-memory replica set. Production was not migrated.

## Command

```bash
npm run test:phase15:migration
```

## Result

| Step | Result |
| --- | --- |
| Dry-run exit | 0 |
| Apply exit | 0 |
| Matched blocks | 2 |
| Would insert / inserted nights | 2 |
| Missing room type | none |
| Missing unit | none |
| Ambiguous mappings | none |
| Orphans | none |
| Conflicts | none |
| Legacy active blocks | 2 |
| V2 active nights | 2 |

The two counts are equal because each synthetic legacy block mapped to one approved unit-night. They remain separate authorities. After a future production cutover, sellable capacity must come from `inventoryNights` only.

Machine-readable output is in `MIGRATION_REHEARSAL.json`.
