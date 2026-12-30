# Phase 14 visual QA

Screenshots were captured from the isolated payments server with fake notification providers, Inventory V2 off and public booking gates off.

## Desktop

- The unknown ledger states that confirmation does not mean the reservation was paid. Paid, refunded and balance read Unknown. Deposit due is omitted because no deposit policy is recorded.
- After a USD 100.00 bank-transfer deposit, the ledger shows quoted total USD 300.00, paid USD 100.00, refunded USD 0.00 and balance USD 200.00.
- An attempted USD 250.00 balance payment shows `This payment would exceed the quoted total.`
- Reversal keeps the original deposit row, adds a reversal row with the recorded reason, and returns the ledger to unpaid with balance USD 300.00.
- Notification history shows Failed, attempts, a safe fake-provider error and a Retry notification action.
- After retry, the status reads `Sent — provider accepted the request. Guest receipt is not confirmed.`

## Mobile

- The same ledger, validation, reversal and notification states are readable on the Pixel 5 viewport.
- Record payment, confirmation checkbox and retry confirmation remain usable without horizontal overflow in the cropped cards.

## Privacy

Cropped screenshots do not include guest email, phone or WhatsApp message bodies. Payment amounts and receipt references are synthetic isolated values.

## Notes

The older payment summary still shows `Payment status: not recorded` when no ledger rows exist. Manual WhatsApp remains in the guest composer below notification history.
