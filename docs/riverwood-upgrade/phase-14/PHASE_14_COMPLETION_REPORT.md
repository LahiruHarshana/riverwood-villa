# Phase 14 completion report

Phase 14 added an admin payment ledger and a persistent notification outbox on top of Phase 13. Public booking, inventory authority and historical price snapshots stay unchanged. Nothing was deployed or pushed.

## Implementation

- Reservation details now show quoted total, paid amount, refunded amount, balance and ledger history
- Staff can record deposit, balance, refund and correction entries for Pay at property and Bank transfer
- Posted ledger rows are append-only; corrections and reversals are new entries with a reason
- Historical bookings with no ledger rows stay **Unknown**. Confirmation does not imply payment
- Deposit due and balance due appear only when booking settings contain an applicable deposit policy
- Notification events cover booking request, staff confirmation, cancellation or decline, payment recorded and pre-arrival
- Outbox rows are created after the reservation or payment transaction commits
- Provider failure does not roll back or duplicate a booking or payment
- Retries are explicit, bounded to three attempts, and idempotent
- Sent status means the provider accepted the request. Guest receipt is not confirmed
- Manual WhatsApp composer actions stay separate from server-sent messages
- No card capture, payment gateway, invented bank details, taxes, deposit percentages or refund policy

`PUBLIC_BOOKING_V2`, Inventory V2 and public rate-plan sales remain off. Production guest traffic stays on the legacy `/api/availability` and `/api/bookings` path.

## Verification

See `TEST_RESULTS.md`, `SCREENSHOT_INDEX.md` and `VISUAL_QA_REPORT.md`.
