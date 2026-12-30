# Phase 12 test results

Executed on 2026-12-25 in the local developer environment. Isolated MongoDB replica sets and synthetic data were used for persistence and real API tests. Production databases were not modified.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS on rerun |
| `npm run test:unit` | PASS (84 tests) |
| `npm run test:integration` | PASS (84 tests) |
| `npm run test:e2e -- --workers=1` | PASS (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run test:e2e:rates` | PASS on rerun (2 passed) |
| `npm run test:e2e:dynamic` | PASS (2 passed) |
| `npm run test:e2e:calendar` | PASS (4 passed) |
| `npm run test:e2e:reservations` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:manual-booking` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:reservation-calendar` | PASS (3 passed, 6 skipped) |
| `npm run test:e2e:booking-settings` | PASS (2 passed, 2 skipped) |
| `npm run build` | PASS |

## Separated counts

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit | 84 | 0 | 0 |
| Integration | 84 | 0 | 0 |
| Mocked Playwright e2e | 60 | 0 | 22 |
| Publication Playwright | 9 | 0 | 9 |
| Real rate-plan Playwright | 2 | 0 | 0 |
| Real dynamic-pricing Playwright | 2 | 0 | 0 |
| Real calendar Playwright | 4 | 0 | 0 |
| Real reservation Playwright | 2 | 0 | 2 |
| Real manual-booking Playwright | 2 | 0 | 2 |
| Real reservation-calendar Playwright | 3 | 0 | 6 |
| Real booking-settings Playwright | 2 | 0 | 2 |

Skipped Playwright tests are desktop-only flows that are intentionally skipped on the mobile project, or the reverse.

## Booking settings coverage

Unit tests cover legacy defaults, contradictory validation, saved-versus-active automatic confirmation, preview scenarios and bank-account redaction.

Integration tests cover defaults, confirmed save, redacted history, stale version rejection, preview without writes, historical snapshot preservation and rejection of Inventory V2 activation.

The real booking-settings Playwright suite rejects an unauthenticated GET, saves and reloads check-in times, shows validation and preview states, records history, rejects a stale version and opens the mobile settings screen.

## Notes

`npm run test:e2e` was run with `PLAYWRIGHT_PORT=3015` because port 3002 was already occupied by an unrelated local Next.js process.

First-run failures and reruns:

- `npm run typecheck` first failed because the settings PUT response specified `settings` twice.
- `npm run lint:all` first failed on a missing `load` effect dependency in the settings page.
- The first `npm run test:e2e:rates` run failed on desktop while waiting for `Total USD 300.00`. The suite passed on immediate rerun. Phase 12 did not change the pricing preview page.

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
- `npm run test:e2e:booking-settings`

`npm run test:e2e` uses browser API fixtures and is identified as mocked UI coverage.

Authorization was verified by the real Playwright suite returning 401 for an unauthenticated settings request.

## Unverified scenarios

- Live Firebase production authentication was not used.
- Automatic confirmation activation was not enabled or browser-tested.
- Public booking policy activation was not enabled.
- Production database reads and writes were not performed.
