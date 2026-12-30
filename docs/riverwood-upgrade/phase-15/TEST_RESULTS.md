# Phase 15 test results

Executed on 2026-12-25 in the local developer environment. Isolated MongoDB replica sets and synthetic data were used. Production databases were not read or modified. Notification providers were fake. No real email or WhatsApp messages were sent.

`npm run build` was not used because it would load `.env` and could query the production database from `sitemap.xml`. The isolated production build is `npm run build:isolated`.

## Quality gates

| Gate | Command | First run | Final |
| --- | --- | --- | --- |
| Typecheck | `npm run typecheck` | PASS | PASS |
| Lint | `npm run lint` | PASS | PASS |
| Lint all | `npm run lint:all` | PASS | PASS |
| Unit | `npm run test:unit` | PASS (97 passed, 0 failed, 0 skipped) | PASS (97 / 0 / 0) |
| Integration | `npm run test:integration` | PASS (109 passed, 0 failed, 0 skipped) | PASS (109 / 0 / 0) |
| Mocked Playwright | `npm run test:e2e -- --workers=1` | FAIL (59 passed, 1 failed, 22 skipped) | PASS (60 passed, 0 failed, 22 skipped) |
| Publication | `npm run test:e2e:publication` | PASS (9 passed, 0 failed, 9 skipped) | PASS |
| Rates | `npm run test:e2e:rates` | FAIL (1 passed, 1 failed, 0 skipped) | PASS (2 passed, 0 failed, 0 skipped) |
| Dynamic pricing | `npm run test:e2e:dynamic` | PASS (2 passed, 0 failed, 0 skipped) | PASS |
| Calendar | `npm run test:e2e:calendar` | PASS (4 passed, 0 failed, 0 skipped) | PASS |
| Reservations | `npm run test:e2e:reservations` | PASS (2 passed, 0 failed, 2 skipped) | PASS |
| Manual booking | `npm run test:e2e:manual-booking` | PASS (2 passed, 0 failed, 2 skipped) | PASS |
| Reservation calendar | `npm run test:e2e:reservation-calendar` | PASS (3 passed, 0 failed, 6 skipped) | PASS |
| Booking settings | `npm run test:e2e:booking-settings` | PASS (2 passed, 0 failed, 2 skipped) | PASS |
| Public booking | `npm run test:e2e:public-booking` | FAIL (4 passed, 1 failed, 1 skipped) | PASS (5 passed, 0 failed, 1 skipped) |
| Payments | `npm run test:e2e:payments` | PASS (2 passed, 0 failed, 0 skipped) | PASS |
| Phase 15 Playwright | `npm run test:e2e:phase15` | FAIL during earlier journey hardening | PASS (A 6/3, B 7/2, C 6/3, D 6/3; 25 passed, 11 skipped) |
| Isolated production build | `npm run build:isolated` | FAIL (`/sitemap.xml` exceeded 60s three times) | PASS after sitemap timeout, MongoDB selection timeout and isolated seed |
| Migration rehearsal | `npm run test:phase15:migration` | PASS | PASS |

## First-run failures and reruns

1. Mocked Playwright first run failed on `phase-06-visual-remaining.spec.ts` “06 multiple bathrooms” while waiting for **Add bathroom**. Classification: environment/test timing after the mocked suite moved to an isolated server. A later rerun reached the bathrooms step. A temporary heading assertion then failed because two headings matched `/bathrooms/i`. The test now waits for the **Add bathroom** button. Final rerun: 60 passed, 22 skipped.
2. Rates first run failed on desktop while waiting for `Deposit USD 60.00`. Mobile passed. Classification: recurring pricing-preview race. The test now waits for loaded plan checkboxes and `pricing-preview-results`. Rerun: 2 passed.
3. Public booking first run failed on mobile double-submit. Classification: test defect. `Promise.all` of two Playwright clicks waited for the button to become enabled again after the first click disabled it. The test now fires two DOM clicks. Rerun: 5 passed, 1 skipped.
4. Isolated build first run compiled, then `/sitemap.xml` timed out because room lookup could hang on MongoDB selection. A later isolated build failed on Google font module resolution; that run is recorded as an environment failure. Final isolated build passed and emitted `/sitemap.xml`.

Failed runs are not labelled as passed.

## Phase 15 Playwright counts

| Config | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| A legacy public | 6 | 0 | 3 |
| B admin, Inventory V2 off | 7 | 0 | 2 |
| C isolated Inventory V2 | 6 | 0 | 3 |
| D gated public V2 | 6 | 0 | 3 |
| Total | 25 | 0 | 11 |

Skipped tests are the keyboard check outside desktop config B, plus viewport skips already encoded in the suite.
