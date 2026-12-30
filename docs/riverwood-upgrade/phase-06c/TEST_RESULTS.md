# Phase 06C test results

Executed on 2026-12-23 in the local developer environment. Isolated MongoDB replica sets were used for persistence tests. Production databases were not modified.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS |
| `npm run test:unit` | PASS (45 tests) |
| `npm run test:integration` | PASS (38 tests) |
| `npm run test:e2e -- --workers=1` | PASS (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run build` | PASS |
| `npm run test:production-media-isolation` | PASS |

## Separated verification

| Surface | Result | Notes |
| --- | --- | --- |
| Real database integration tests | PASS | Vitest + mongodb-memory-server replica set |
| Browser tests with mocked APIs | PASS | Default Playwright suite |
| Browser tests with actual room APIs | PASS | Isolated publication suite, no wizard/publication mocks |
| Firebase emulator verification | NOT VERIFIED | Firebase CLI / emulator not available |
| Real Firebase verification | NOT VERIFIED | Not exercised |
| Real Cloudinary verification | NOT VERIFIED | Local fixture media only |

These results are not combined into a single verified production-auth status.

## Coverage added or confirmed

- Genuine publication persistence
- Draft isolation
- Public room visibility
- Invalid publication rejection
- Failed publication rollback
- Concurrent editing / stale version
- Multi-unit publication restriction
- Mapping proposal and isolated approval
- Mapping approval invalidation
- Villa configuration validation
- Count consistency
- Legacy booking and room-block preservation
- Production media fixture isolation
