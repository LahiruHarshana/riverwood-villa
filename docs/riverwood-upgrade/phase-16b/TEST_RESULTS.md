# Phase 16B test results

Production was not used. Flags stayed off.

## First-run failures

| Gate | Result |
| --- | --- |
| Phase 16B integration, first run | 4 failed: apply post-check could not see uncommitted nights; one database name exceeded 63 characters; index setup hung when invoked with `spawnSync` against the in-memory replica set |
| Isolated rehearsal | Not run until the apply session check and async index-setup invocation were fixed |

## Final results

| Gate | Result |
| --- | --- |
| `npm run typecheck` | passed |
| `npm run lint` | passed |
| `npm run test:unit` | 20 files, 103 tests passed |
| `npm run test:integration` | 23 files, 117 tests passed |
| Phase 16B unit and integration subset | 10 tests passed |
| `npm run test:phase15:migration` | dry-run 0, apply 0, 2 blocks / 2 nights |
| `npm run test:phase16b:rehearsal` | exit 0, index setup exit 0, stop cases exit 2, interrupted apply exit 3 |
| `npm run build:isolated` | passed |

The first-run integration failures were fixed before the final recorded runs. Final gates passed.
