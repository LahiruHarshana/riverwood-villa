# Phase 09 test results

Executed on 2026-12-24 and 2026-12-25 in the local developer environment. Isolated MongoDB replica sets and synthetic data were used for persistence and real API tests. Production databases were not modified.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS |
| `npm run test:unit` | PASS (71 tests) |
| `npm run test:integration` | PASS (66 tests) |
| `npm run test:e2e -- --workers=1` | PASS (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run test:e2e:rates` | PASS (2 passed) |
| `npm run test:e2e:dynamic` | PASS (2 passed) |
| `npm run test:e2e:calendar` | PASS (4 passed) |
| `npm run test:e2e:reservations` | PASS (2 passed, 2 skipped) |
| `npm run build` | PASS |

## Separated counts

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit | 71 | 0 | 0 |
| Integration | 66 | 0 | 0 |
| Mocked Playwright e2e | 60 | 0 | 22 |
| Publication Playwright | 9 | 0 | 9 |
| Real rate-plan Playwright | 2 | 0 | 0 |
| Real dynamic-pricing Playwright | 2 | 0 | 0 |
| Real calendar Playwright | 4 | 0 | 0 |
| Real reservation Playwright | 2 | 0 | 2 |

Skipped Playwright tests are desktop-only visual captures that are intentionally skipped on the mobile project, or the reverse.

## Reservation coverage

Unit tests cover valid and invalid lifecycle transitions, honest missing payment data, synthetic legacy items and list-query parsing.

Integration tests cover list search and pagination, legacy detail compatibility, status confirmation, idempotent retries, invalid transitions, stale guest edits, guest and note persistence, date modification with preserved historical totals, conflicting date rollback, assignment rejection while Inventory V2 is disabled, and isolated V2 assignment conflicts.

The real reservation Playwright suite rejects an unauthenticated list request, exercises desktop list/filter/detail/confirm/edit/conflict/note flows, and opens the mobile list and detail screens.

## Notes

`npm run test:e2e` was run with `PLAYWRIGHT_PORT=3015` because port 3002 was already occupied by an unrelated local Next.js process.

`npm run test:e2e:rates` initially failed because Chrome date inputs on the pricing preview page did not always keep the filled stay dates. The rate-plan Playwright spec now asserts the filled date values before calculating the preview. The suite then passed.

A first reservation screenshot recapture failed because the activity screenshot waited for a refresh button that the note save had already cleared, and because the mobile list assertion targeted a hidden desktop table cell. The spec now waits for the filtered list, asserts the visible mobile card, and captures activity after the note is saved. The suite then passed.

## Real versus mocked tests

`npm run test:e2e:reservations` uses an isolated MongoDB replica set and real admin APIs. `npm run test:e2e` uses browser API fixtures and is identified as mocked UI coverage.

## Unverified scenarios

- Live Firebase production authentication was not used. Isolated test auth and mocked admin fixtures were used instead.
- Physical assignment UI was not exercised in the browser because Inventory V2 remains disabled. Assignment conflict behavior was verified in an isolated integration test that enabled V2 only for that process.
- Real WhatsApp or email delivery was not tested.
- Production database reads and writes were not performed.
