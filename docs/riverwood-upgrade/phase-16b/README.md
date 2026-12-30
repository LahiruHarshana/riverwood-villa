# Phase 16B migration safety closure

Phase 16B made the isolated migration fail closed, corrected mapping approval, and documented that V2 bookings do not dual-write `roomBlocks`.

Production was not accessed. The four activation flags stay off.

## Contents

| File | Purpose |
| --- | --- |
| `COMMAND_CONTRACTS.md` | Dry-run, apply and index-setup contracts |
| `RECONCILIATION_EVIDENCE.md` | Isolated rehearsal counts and stop cases |
| `REHEARSAL.json` | Machine-readable rehearsal output |
| `MAPPING_APPROVAL.md` | Why approval previously failed to set readiness, and the corrected behaviour |
| `FORWARD_RECOVERY.md` | Forward-recovery procedure and stop-sales condition |
| `TEST_RESULTS.md` | First-run failures and final gate results |
| `GO_NO_GO.md` | Owner-review recommendation |

## Isolated commands

```bash
npx vitest run tests/unit/mapping-approval-complete.test.ts tests/integration/phase-16b-migration-safety.test.ts
npm run test:phase16b:rehearsal
```
