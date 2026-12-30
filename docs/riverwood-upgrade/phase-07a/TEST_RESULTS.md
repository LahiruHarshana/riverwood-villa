# Phase 07A test results

Executed on 2026-12-23 in the local developer environment. Isolated MongoDB replica sets were used for persistence tests. Production databases were not modified.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS |
| `npm run test:unit` | PASS (57 tests) |
| `npm run test:integration` | PASS (44 tests) |
| `npm run test:e2e -- --workers=1` | PASS (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run test:e2e:rates` | PASS (2 passed) |
| `npm run build` | PASS |

## Separated counts

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit | 57 | 0 | 0 |
| Integration | 44 | 0 | 0 |
| Mocked Playwright e2e | 60 | 0 | 22 |
| Publication Playwright | 9 | 0 | 9 |
| Real rate-plan Playwright | 2 | 0 | 0 |

Skipped Playwright tests are desktop-only visual captures that are intentionally skipped on the mobile project, or the reverse.

## Pricing fixture results

Isolated synthetic room base USD 100.00, stay 3 nights, taxes and fees explicitly configured as zero for these fixtures only.

| Plan | Expected nightly | Expected 3-night total | Actual |
| --- | --- | --- | --- |
| Standard Rate | USD 100.00 | USD 300.00 | PASS |
| Non-refundable, 15% below Standard | USD 85.00 | USD 255.00 | PASS |
| Breakfast Included, USD 15 above Standard | USD 115.00 | USD 345.00 | PASS |
| Breakfast Non-refundable, 10% below Breakfast Included | USD 103.50 | USD 310.50 | PASS (integration/unit) |
| Early Bird, 20% below Standard, 30-day advance | eligible / ineligible by booking date | PASS |
| Long Stay, 25% below Standard, min 7 nights | 3 nights ineligible; 7 nights USD 525.00 | PASS |

After the room base price changed to USD 120.00:

| Plan | Expected nightly | Actual |
| --- | --- | --- |
| Standard Rate | USD 120.00 | PASS |
| Non-refundable | USD 102.00 | PASS |
| Breakfast Included | USD 135.00 | PASS |
| Breakfast Non-refundable | USD 121.50 | PASS (integration) |

Historical booking `Historical Guest` totalPrice remained 300.

Pricing preview inventory writes: 0 for `roomBlocks`, `inventoryNights`, `payments` and `reservationItems`. The isolated fixture booking count remained 1.

## Separated verification

| Surface | Result | Notes |
| --- | --- | --- |
| Real database integration tests | PASS | Vitest + mongodb-memory-server replica set |
| Browser tests with mocked APIs | PASS | Default Playwright suite |
| Browser tests with actual rate-plan APIs | PASS | Isolated rates suite, no rate-plan or pricing mocks |
| Publication regression | PASS | Isolated Phase 06C suite |
| Firebase emulator verification | NOT VERIFIED | Isolated test cookie used |
| Real Firebase verification | NOT VERIFIED | Not exercised |
| Production database | NOT VERIFIED | Not modified |

These results are not combined into a single verified production-auth status.
