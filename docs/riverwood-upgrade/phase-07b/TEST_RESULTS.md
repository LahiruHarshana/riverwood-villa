# Phase 07B test results

Executed on 2026-12-24 in the local developer environment. Isolated MongoDB replica sets were used for persistence and real API tests. Production databases were not modified.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS |
| `npm run test:unit` | PASS (62 tests) |
| `npm run test:integration` | PASS (50 tests) |
| `npm run test:e2e -- --workers=1` | PASS (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run test:e2e:rates` | PASS (2 passed) |
| `npm run test:e2e:dynamic` | PASS (2 passed) |
| `npm run build` | PASS |

## Separated counts

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit | 62 | 0 | 0 |
| Integration | 50 | 0 | 0 |
| Mocked Playwright e2e | 60 | 0 | 22 |
| Publication Playwright | 9 | 0 | 9 |
| Real rate-plan Playwright | 2 | 0 | 0 |
| Real dynamic-pricing Playwright | 2 | 0 | 0 |

Skipped Playwright tests are desktop-only visual captures that are intentionally skipped on the mobile project, or the reverse.

## Pricing fixture results

Synthetic isolated room base USD 100. Peak season USD 150. Daily override USD 180. Stay 2026-08-10 to 2026-08-13, checkout exclusive.

| Night | Effective accommodation | Source |
| --- | --- | --- |
| 2026-08-10 | USD 100.00 | Room base |
| 2026-08-11 | USD 150.00 | Seasonal rate |
| 2026-08-12 | USD 180.00 | Daily override |

Accommodation subtotal USD 430.00. Two extra adults at USD 10 per person per night: USD 60.00. Stay subtotal USD 490.00.

LKR preview used synthetic FX 300. Missing FX rejected the quote. Preview inventory writes remained zero. Historical booking total remained 300.
