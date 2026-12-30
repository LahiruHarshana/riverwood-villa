# Phase 16B reconciliation evidence

The rehearsal used an in-memory replica set only.

Command:

```bash
npm run test:phase16b:rehearsal
```

## Index setup

Exit 0. Verification `{ "ok": true, "missing": [] }`. The process completed without hanging.

## Happy path

| Check | Result |
| --- | --- |
| Dry-run exit | 0 |
| Apply exit | 0 |
| Retry exit | 0 |
| Retry inserted | 0 |
| Active legacy blocks | 3 |
| Active V2 nights | 3 |

The counts are migration evidence only. They are not added together as sellable capacity.

## Stop cases

Each apply returned exit 2. Source block counts were unchanged. Target night counts stayed at the pre-apply value.

| Case | Exit | Nights before | Nights after | Blocks unchanged |
| --- | --- | --- | --- | --- |
| Missing mapping | 2 | 0 | 0 | yes |
| Ambiguous mapping | 2 | 0 | 0 | yes |
| Orphan block | 2 | 0 | 0 | yes |
| Missing booking | 2 | 0 | 0 | yes |
| Conflicting allocations | 2 | 0 | 0 | yes |

The conflict case kept 4 legacy blocks and wrote 0 nights. It did not collapse 4 blocks into 3 nights.

## Interrupted apply

Exit 3. Blocks remained 3. Nights remained 0.

Machine-readable output is in `REHEARSAL.json`.
