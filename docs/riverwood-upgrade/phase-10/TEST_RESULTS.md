# Phase 10 test results

Executed on 2026-12-25 in the local developer environment. Isolated MongoDB replica sets and synthetic data were used for persistence and real API tests. Production databases were not modified.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS |
| `npm run test:unit` | PASS (75 tests) |
| `npm run test:integration` | PASS (76 tests) |
| `npm run test:e2e -- --workers=1` | PASS (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run test:e2e:rates` | PASS on rerun (2 passed) |
| `npm run test:e2e:dynamic` | PASS on rerun (2 passed) |
| `npm run test:e2e:calendar` | PASS (4 passed) |
| `npm run test:e2e:reservations` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:manual-booking` | PASS (2 passed, 2 skipped) |
| `npm run build` | PASS |

## Separated counts

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit | 75 | 0 | 0 |
| Integration | 76 | 0 | 0 |
| Mocked Playwright e2e | 60 | 0 | 22 |
| Publication Playwright | 9 | 0 | 9 |
| Real rate-plan Playwright | 2 | 0 | 0 |
| Real dynamic-pricing Playwright | 2 | 0 | 0 |
| Real calendar Playwright | 4 | 0 | 0 |
| Real reservation Playwright | 2 | 0 | 2 |
| Real manual-booking Playwright | 2 | 0 | 2 |

Skipped Playwright tests are desktop-only flows that are intentionally skipped on the mobile project, or the reverse.

## Manual booking coverage

Unit tests cover source normalization, legacy multi-room and villa rejection, staff-adjustment reason rules and quoted room totals.

Integration tests cover:

- legacy preview without invented taxes or deposits
- legacy single-room create with source, snapshot, `roomBlocks` allocation and a `created` event
- idempotent retry
- conflict preservation of existing reservations
- concurrent last-room booking
- multi-room rejection while Inventory V2 is disabled
- failed allocation rollback
- staff adjustment snapshot with actor and reason
- isolated V2 multi-room create on `inventoryNights` only
- isolated V2 entire-villa create and overlapping villa rejection

The real manual-booking Playwright suite rejects an unauthenticated preview request, exercises desktop form, availability, quote, conflict and success flows, and opens the mobile form.

## Notes

`npm run test:e2e` was run with `PLAYWRIGHT_PORT=3015` because port 3002 was already occupied by an unrelated local Next.js process.

The first `npm run test:e2e:rates` run failed on desktop while waiting for `Deposit USD 60.00`. The first `npm run test:e2e:dynamic` run failed on mobile while waiting for the nightly price breakdown. Both suites passed on immediate rerun. Phase 10 did not change those pricing preview pages.

The first mobile manual-booking screenshot included a large empty region because the capture style moved the off-canvas sidebar into document flow. The capture helper now hides that sidebar on small screens. The recaptured mobile form is `06-mobile-form.png`.

## Real versus mocked tests

These suites use isolated MongoDB and real APIs:

- `npm run test:integration`
- `npm run test:e2e:publication`
- `npm run test:e2e:rates`
- `npm run test:e2e:dynamic`
- `npm run test:e2e:calendar`
- `npm run test:e2e:reservations`
- `npm run test:e2e:manual-booking`

`npm run test:e2e` uses browser API fixtures and is identified as mocked UI coverage.

## Unverified scenarios

- Live Firebase production authentication was not used. Isolated test auth and mocked admin fixtures were used instead.
- Browser create of multi-room and entire-villa stays was not exercised because Inventory V2 remains disabled in the isolated manual-booking server. Those creates were verified in isolated V2 integration tests.
- Real WhatsApp or email delivery was not tested.
- Production database reads and writes were not performed.
