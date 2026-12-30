# Phase 08 test results

Executed on 2026-12-24 in the local developer environment. Isolated MongoDB replica sets and synthetic data were used for persistence and real API tests. Production databases were not modified.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS |
| `npm run test:unit` | PASS (67 tests) |
| `npm run test:integration` | PASS (54 tests) |
| `npm run test:e2e -- --workers=1` | PASS (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run test:e2e:rates` | PASS (2 passed) |
| `npm run test:e2e:dynamic` | PASS (2 passed) |
| `npm run test:e2e:calendar` | PASS (4 passed) |
| `npm run build` | PASS |

## Separated counts

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit | 67 | 0 | 0 |
| Integration | 54 | 0 | 0 |
| Mocked Playwright e2e | 60 | 0 | 22 |
| Publication Playwright | 9 | 0 | 9 |
| Real rate-plan Playwright | 2 | 0 | 0 |
| Real dynamic-pricing Playwright | 2 | 0 | 0 |
| Real calendar Playwright | 4 | 0 | 0 |

Skipped Playwright tests are desktop-only visual captures that are intentionally skipped on the mobile project, or the reverse.

The first `npm run test:e2e` attempt in this session hung after the mocked Next.js server stopped listening on port 3002. The hung process was stopped and the suite was rerun with `--workers=1`.

`npm run test:e2e:rates` initially failed because the rate-plan editor reset form state after a late load. The editor now waits until the plan is loaded before accepting edits. The suite then passed.

## Fixture results

Synthetic isolated room base USD 100. Seasonal rate USD 150. Daily override USD 180.

| Night | Effective accommodation | Source |
| --- | --- | --- |
| 2026-08-10 | USD 100.00 | Room base |
| 2026-08-11 | USD 150.00 | Seasonal rate |
| 2026-08-12 | USD 180.00 | Daily override |

Accommodation total USD 430.00. Derived non-refundable plan followed the Phase 07B 10% decrease rule: USD 90.00 on the base night.

Bulk 10% increase from USD 100.00 produced USD 110.00 with integer half-up rounding. A repeated idempotency key did not compound the price.

Minimum stay 3 rejected a two-night request and accepted a three-night request. CTA applied to check-in, CTD applied to check-out, stop sell applied to the occupied night, and checkout remained exclusive.

A room allocation blocked an overlapping entire-villa allocation. Historical booking total remained 300. Legacy live availability on 2026-08-12 remained 0 from `roomBlocks`.

## Performance

Integration load of a 28-day calendar with multiple room types completed under 5 seconds. An isolated 28-day calendar API response on the synthetic server completed in 17 ms with 3 accommodation groups.

## Real versus mocked tests

`npm run test:e2e:calendar` uses an isolated MongoDB replica set and real admin APIs. `npm run test:e2e` uses browser API fixtures and is identified as mocked UI coverage.
