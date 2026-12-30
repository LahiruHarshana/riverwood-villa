# Phase 14 test results

Executed on 2026-12-25 in the local developer environment. Isolated MongoDB replica sets and synthetic data were used for persistence and real API tests. Production databases were not modified. Resend and WhatsApp used fake providers. No real test messages were sent.

## Quality gates

| Gate | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run lint:all` | PASS |
| `npm run test:unit` | PASS (97 tests) |
| `npm run test:integration` | PASS on rerun (100 tests) |
| `npm run test:e2e -- --workers=1` | PASS on rerun (60 passed, 22 skipped) |
| `npm run test:e2e:publication` | PASS (9 passed, 9 skipped) |
| `npm run test:e2e:rates` | PASS (2 passed) |
| `npm run test:e2e:dynamic` | PASS (2 passed) |
| `npm run test:e2e:calendar` | PASS (4 passed) |
| `npm run test:e2e:reservations` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:manual-booking` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:reservation-calendar` | PASS on rerun (3 passed, 6 skipped) |
| `npm run test:e2e:booking-settings` | PASS (2 passed, 2 skipped) |
| `npm run test:e2e:public-booking` | PASS (5 passed, 1 skipped) |
| `npm run test:e2e:payments` | PASS on rerun (2 passed) |
| `npm run build` | PASS |

## Separated counts

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit | 97 | 0 | 0 |
| Integration | 100 | 0 | 0 |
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
| Real payments Playwright | 2 | 0 | 0 |

Skipped Playwright tests are desktop-only flows that are intentionally skipped on the mobile project, or the reverse.

## First-run failures and reruns

- The first integration run failed concurrent overfill protection and the following reversal total. Two overlapping balance payments both committed because the transaction did not lock the reservation. After the payment transaction incremented `paymentLedgerSeq` on the booking, the suite passed: 100 passed, 0 failed.
- The first `npm run test:e2e:payments` run failed because the isolated server used TypeScript annotations in an `.mjs` file.
- The next payments run failed because unnamed isolated indexes conflicted with named reservation indexes.
- The next payments run failed an assertion that treated the notification introduction copy as a sent-status label.
- The next payments run failed because recording a payment automatically retried the seeded failed notification. Automatic processing now sends only queued rows.
- After those fixes, payments passed: 2 passed, 0 failed. Later screenshot recapture runs also passed: 2 passed.
- The first `npm run test:e2e -- --workers=1` run included `phase-14-real-payments.spec.ts` because the mocked config did not ignore it: 60 passed, 22 skipped, 2 failed. After the ignore was added, the suite passed: 60 passed, 22 skipped.
- The first remaining isolated-suite batch passed publication, rates, dynamic pricing and calendar, then `npm run test:e2e:reservation-calendar` timed out waiting for the isolated web server. The rerun passed: 3 passed, 6 skipped.

`npm run test:e2e` was run with `PLAYWRIGHT_PORT=3015` because port 3002 was already occupied.

## Coverage

Unit tests cover ledger arithmetic, currency mismatch, overpayment, refund limits, reversal exclusion, deposit-due gating, notification wording, retry bounds and credential redaction.

Integration tests cover historical unknown payment state, immutable price snapshots, idempotent payment replay, duplicate references, concurrent payment submissions, reversal without deletion, outbox creation after confirmation, provider failure without reservation rollback, and bounded retry.

The real payments Playwright suite uses isolated MongoDB and fake providers on desktop and mobile. It records a deposit, shows an overpayment error, reverses the entry, shows a failed notification and retries it.
