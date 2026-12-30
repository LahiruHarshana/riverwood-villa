# Phase 14 payment ledger rules

## Storage

Each posted entry stores:

- integer `amountMinor`
- reservation currency
- method: `pay_at_property` or `bank_transfer`
- optional transaction or receipt reference
- payment date
- actor uid
- internal note
- kind: `deposit`, `balance`, `refund`, `correction` or `reversal`

The reservation quoted total and pricing snapshot are not rewritten when a payment is recorded.

## Arithmetic

- Paid amount is the sum of active non-refund entries
- Refunded amount is the sum of active refund entries
- Net paid is paid minus refunded
- Balance is quoted total minus net paid
- A reversal excludes the original entry from the active totals and leaves both rows in history

## Unknown historical state

If a reservation has no ledger rows, paid, refunded and balance are unknown. A confirmed status is not treated as paid. The older reservation summary still reports `Not recorded` when no payment rows exist.

## Validation

The server rejects:

- missing confirmation
- non-positive or non-integer minor amounts
- currency that does not match the reservation
- a payment method that is not enabled in booking settings
- a duplicate reference
- a payment that would exceed the quoted total
- a refund that exceeds recorded net payments
- a refund or correction without a reason
- a second reversal of the same entry
- silent edit or delete of a posted entry

Concurrent submissions lock the reservation document inside the transaction so two payments cannot both overfill the quoted total.

## Deposit and balance due

Deposit due is shown only when `depositEnabled` is true and `depositPercent` is recorded. Otherwise the UI omits deposit due. No deposit percentage is invented.
