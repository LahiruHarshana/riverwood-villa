# Phase 15B test results

Executed on 2026-12-26 in the local developer environment. Isolated MongoDB replica sets and synthetic data were used. Production databases were not read or modified. Notification providers were fake.

Commands that needed a durable log used `node scripts/run-logged.mjs`, which preserves the child exit status. Failed first runs are not labelled as passed.

## Quality gates

| Gate | Command | First run | Rerun / final |
| --- | --- | --- | --- |
| Typecheck | `npm run typecheck` | PASS | PASS |
| Lint | `npm run lint` | PASS | PASS |
| Lint all | `npm run lint:all` | PASS | PASS |
| Unit | `npm run test:unit` | PASS (101 passed, 0 failed, 0 skipped) | PASS (101 / 0 / 0) |
| Integration | `npm run test:integration` | FAIL in sandbox (22 files failed, 109 skipped; MongoMemoryServer exit 48) | PASS (109 / 0 / 0) |
| Isolated sitemap | `npm run test:sitemap:isolated` | FAIL (server wait used `127.0.0.1` and piped stdio) | PASS (normal 200 with room URL; empty 200 without room URL; unavailable 500) |
| Phase 15B Playwright | `npm run test:e2e:phase15b` | FAIL (5 passed, 2 failed, 20 skipped) | PASS (7 passed, 0 failed, 20 skipped) |
| Rates | `npm run test:e2e:rates` | PASS (2 / 0 / 0) | Not rerun |
| Dynamic pricing | `npm run test:e2e:dynamic` | PASS (2 / 0 / 0) | Not rerun |
| Publication | `npm run test:e2e:publication` | PASS (9 / 0 / 9) | Not rerun |
| Calendar | `npm run test:e2e:calendar` | PASS (4 / 0 / 0) | Not rerun |
| Reservations | `npm run test:e2e:reservations` | FAIL (1 passed, 1 failed, 2 skipped) | PASS (2 / 0 / 2) |
| Manual booking | `npm run test:e2e:manual-booking` | PASS (2 / 0 / 2) | Not rerun |
| Reservation calendar | `npm run test:e2e:reservation-calendar` | PASS (3 / 0 / 6) | Not rerun |
| Booking settings | `npm run test:e2e:booking-settings` | PASS (2 / 0 / 2) | Not rerun |
| Public booking | `npm run test:e2e:public-booking` | PASS (5 / 0 / 1) | Not rerun |
| Payments | `npm run test:e2e:payments` | PASS (2 / 0 / 0) | Not rerun |
| Phase 15 Playwright | `npm run test:e2e:phase15` | PASS (A 6/3, B 7/2, C 6/3, D 6/3; 25 passed, 11 skipped) | Not rerun |
| Mocked Playwright | `npm run test:e2e -- --workers=1` | FAIL (56 passed, 4 failed, 22 skipped) | PASS (60 / 0 / 22) |
| Isolated production build | `npm run build:isolated` | FAIL (sitemap lookup timed out during prerender) | PASS, including seeded `/rooms/deluxe-double-room` |

## First-run failures and reruns

1. Integration first run failed because MongoMemoryServer could not start in the sandbox. Classification: environment. Unsandboxed rerun: 109 passed.
2. Isolated sitemap first run never reached the Next server. Classification: test harness (`127.0.0.1` wait plus piped stdio). Rerun: normal, empty and unavailable cases passed.
3. Phase 15B first run failed tablet and mobile reservation checks because `getByText("Payment")` matched the hidden desktop table header. Classification: test defect. The cards already showed Payment. Rerun after the assertion scoped to the cards: 7 passed, 20 skipped.
4. Reservations first run waited for the old placeholder `search guest`. Classification: test defect after the placeholder change. Rerun: 2 passed, 2 skipped.
5. Mocked Playwright first run failed the old search placeholder, a bathrooms wait, and a hidden mapping status on mobile. Classification: test defects plus one recurring bathrooms timing failure. Rerun: 60 passed, 22 skipped.
6. Isolated build first run failed because sitemap prerender timed out while `getPublicRooms()` created indexes under 9 workers. Classification: product/runtime. After the sitemap lookup stopped creating indexes, the rerun passed and kept room URLs.

## Phase 15B Playwright counts

| Config | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| A public menu | 1 | 0 | 8 |
| B reservations | 3 | 0 | 6 |
| C mapping and timeline | 3 | 0 | 6 |
| Total | 7 | 0 | 20 |

Skipped tests are the config and viewport combinations encoded in the suite.
