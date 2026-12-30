# Phase 14 API contracts

All routes require verified admin authentication. Unauthenticated requests return 401.

## GET `/api/admin/reservations/[id]/payments`

Returns the reservation ledger summary and posted entries. Historical bookings with no entries return `historicalUnknown: true` and null paid, refunded and balance amounts.

## POST `/api/admin/reservations/[id]/payments`

Records a ledger entry. Requires `confirm: true`.

```json
{
  "kind": "deposit",
  "amountMinor": 10000,
  "currency": "USD",
  "method": "bank_transfer",
  "reference": "RCPT-100",
  "paidAt": "2026-12-25",
  "note": "Optional internal note",
  "reason": "Required for refund or correction",
  "confirm": true,
  "idempotencyKey": "optional-key"
}
```

Success returns the updated ledger with HTTP 201. Duplicate references return 409. Validation errors return 400.

## POST `/api/admin/reservations/[id]/payments/[paymentId]/reverse`

Appends a reversal entry. Requires `reason` and `confirm: true`. The original row stays in history.

## GET `/api/admin/reservations/[id]/notifications`

Returns outbox rows for the reservation, including status label, attempts, provider metadata and a safe error summary. Guest message bodies are omitted.

## POST `/api/admin/notifications/[id]/retry`

Retries a failed or delivery-unknown row. Requires `confirm: true`. Sent rows and rows that already used three attempts return 400.

## Reservation detail

`GET /api/admin/reservations/[id]` now includes `paymentLedger` and `notifications` on the reservation object. Existing `paymentStatusLabel` and `outstandingBalanceLabel` remain `Not recorded` when no payment rows exist.

## Public booking

Legacy `POST /api/bookings` still creates a pending request. After commit it enqueues enabled notification channels through the outbox. Provider failure does not change the booking response contract.
