# Phase 11 test results

Executed on 2026-12-25 in the local developer environment. Isolated MongoDB replica sets and synthetic data were used for persistence and real API tests. Production databases were not modified.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS |
| `npm run test:unit` | PASS (79 tests) |
| `npm run test:integration` | PASS (80 tests) |
| `npm run test:e2e -- --workers=1` | PASS (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run test:e2e:rates` | PASS (2 passed) |
| `npm run test:e2e:dynamic` | PASS (2 passed) |
| `npm run test:e2e:calendar` | PASS (4 passed) |
| `npm run test:e2e:reservations` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:manual-booking` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:reservation-calendar` | PASS on rerun (3 passed, 6 skipped) |
| `npm run build` | PASS on rerun |

## Separated counts

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit | 79 | 0 | 0 |
| Integration | 80 | 0 | 0 |
| Mocked Playwright e2e | 60 | 0 | 22 |
| Publication Playwright | 9 | 0 | 9 |
| Real rate-plan Playwright | 2 | 0 | 0 |
| Real dynamic-pricing Playwright | 2 | 0 | 0 |
| Real calendar Playwright | 4 | 0 | 0 |
| Real reservation Playwright | 2 | 0 | 2 |
| Real manual-booking Playwright | 2 | 0 | 2 |
| Real reservation-calendar Playwright | 3 | 0 | 6 |

Skipped Playwright tests are desktop-only flows that are intentionally skipped on the tablet or mobile project, or the reverse.

## Reservation timeline coverage

Unit tests cover checkout-exclusive placement, overlapping bar lanes, status colors, and legacy or unmapped labels that do not invent a unit assignment.

Integration tests cover:

- requested-range queries and legacy room-type labels
- pending holds and checkout-exclusive span
- legacy blocks
- villa band display for an entire-villa booking
- conflicting date-change rollback that keeps the original stay and `roomBlocks`
- isolated V2 pending holds, maintenance blocks and entire-villa occupancy on both included units

The real reservation-calendar Playwright suite rejects an unauthenticated calendar request, exercises desktop filters, block and villa display, unmapped Family Room rows, conflict preview, reservation detail access, tablet week navigation and the mobile stay list.

## Notes

`npm run test:e2e` was run with `PLAYWRIGHT_PORT=3015` because port 3002 was already occupied by an unrelated local Next.js process.

First-run failures and reruns:

- `npm run lint:all` first failed on an unused `setSource` setter. A Source filter was added.
- `npm run lint:all` then failed on `set-state-in-effect` because the loader set loading state synchronously. The fetch was inlined in the effect.
- The isolated reservation-calendar server first returned 500 because `ensureReservationIndexes` created a named `roomBlocks` date index that conflicted with the existing `dateKey_1_active_1` index. The extra named index was removed.
- The first `npm run test:e2e:reservation-calendar` run failed 3 and skipped 6 because of that 500. After the index fix the suite passed 3 and skipped 6.
- The desktop suite then failed because `getByRole('alert')` matched the Next.js route announcer. The conflict assertion now uses `.calendar-conflict`.
- The mobile suite then failed because `Pending Guest` matched a hidden desktop bar. The assertion now uses the mobile stay test id.
- An integration villa-band assertion failed when `includedUnitIds` was empty. The villa band is now shown whenever villa configuration exists.
- Desktop screenshots `03` and `04` were first byte-identical. `03` now starts on 2026-11-12 and `04` filters Family Room.
- The mobile screenshot first hid Pending Guest because mobile bars inherited `position: absolute`. Mobile bars are now static and full width.
- The first `npm run build` failed because `/api/admin/calendar` re-exported `runtime`. The alias now declares `runtime` locally. The rebuild passed.
- A later tablet screenshot omitted the sticky sidebar. Capture CSS again sets the sidebar to `position: static` and the tablet shot was recaptured.

This Phase 11 run of `test:e2e:rates` and `test:e2e:dynamic` passed on the first attempt.

## Real versus mocked tests

These suites use isolated MongoDB and real APIs:

- `npm run test:integration`
- `npm run test:e2e:publication`
- `npm run test:e2e:rates`
- `npm run test:e2e:dynamic`
- `npm run test:e2e:calendar`
- `npm run test:e2e:reservations`
- `npm run test:e2e:manual-booking`
- `npm run test:e2e:reservation-calendar`

`npm run test:e2e` uses browser API fixtures and is identified as mocked UI coverage.

Authorization for the calendar API was verified by the real Playwright suite returning 401 for an unauthenticated request. Persistence tests call the timeline service directly against isolated MongoDB.

## Unverified scenarios

- Live Firebase production authentication was not used. Isolated test auth and mocked admin fixtures were used instead.
- Drag-to-move was not browser-tested because it stays disabled while Inventory V2 is off.
- Browser confirmation of a successful date change was not exercised. Conflict preview and rollback were verified.
- Live V2 unit rows in the default application configuration were not browser-tested because Inventory V2 remains disabled. Those rows were verified in isolated V2 integration tests.
- Production database reads and writes were not performed.
