# Phase 13 test results

Executed on 2026-12-25 in the local developer environment. Isolated MongoDB replica sets and synthetic data were used for persistence and real API tests. Production databases were not modified.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS on rerun |
| `npm run test:unit` | PASS (90 tests) |
| `npm run test:integration` | PASS on rerun (92 tests) |
| `npm run test:e2e -- --workers=1` | PASS on rerun (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run test:e2e:rates` | PASS (2 passed) |
| `npm run test:e2e:dynamic` | PASS on rerun (2 passed) |
| `npm run test:e2e:calendar` | PASS (4 passed) |
| `npm run test:e2e:reservations` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:manual-booking` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:reservation-calendar` | PASS (3 passed, 6 skipped) |
| `npm run test:e2e:booking-settings` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:public-booking` | PASS on rerun (5 passed, 1 skipped) |
| `npm run build` | PASS |

## Separated counts

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit | 90 | 0 | 0 |
| Integration | 92 | 0 | 0 |
| Mocked Playwright e2e | 60 | 0 | 22 |
| Publication Playwright | 9 | 0 | 9 |
| Real rate-plan Playwright | 2 | 0 | 0 |
| Real dynamic-pricing Playwright | 2 | 0 | 0 |
| Real calendar Playwright | 4 | 0 | 0 |
| Real reservation Playwright | 2 | 0 | 2 |
| Real manual-booking Playwright | 2 | 0 | 2 |
| Real reservation-calendar Playwright | 3 | 0 | 6 |
| Real booking-settings Playwright | 2 | 0 | 2 |
| Real public-booking Playwright | 5 | 0 | 1 |

Skipped Playwright tests are desktop-only flows that are intentionally skipped on the mobile project, or the reverse. The public-booking API compatibility test runs once on desktop.

## First-run failures and reruns

- `npm run lint:all` first failed because `requestQuote` was used before it was declared in `BookingSearch`.
- The first integration run failed the idempotent retry because quote revalidation ran before the stored idempotency key was returned. After the retry path returned the original booking first, the suite passed: 92 passed, 0 failed.
- The first `npm run test:e2e:public-booking` run failed the unavailable-room assertion because the locator also matched the honest multi-room and villa notices. After the assertion targeted the error note, a later run passed. The final suite result is 5 passed, 1 skipped.
- The first `npm run test:e2e:dynamic` run failed on mobile while waiting for `nightly-price-breakdown`. The suite passed on immediate rerun.
- The first `npm run test:e2e -- --workers=1` run failed the Phase 05 visual capture because `A01` matched two elements. The suite passed on rerun: 60 passed, 22 skipped.

`npm run test:e2e` was run with `PLAYWRIGHT_PORT=3015` because port 3002 was already occupied.

## Coverage

Unit tests cover default gates, checkout-exclusive nights, child capacity, rate-plan sellability and quote fingerprints.

Integration tests cover checkout-exclusive availability, child capacity, hidden admin rate plans, missing FX, V2-off multi-room and villa rejection, quote versus submit revalidation, stop sell, pending holds, historical snapshots, idempotent retry, concurrent 409 and isolated V2 multi-room versus villa competition.

The real public-booking Playwright suite covers desktop and mobile success, validation, stale quote, unavailable room, double submission, marketing pages, legacy POST compatibility and villa rejection while Inventory V2 is off.
