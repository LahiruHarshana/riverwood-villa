# Phase 14 limitations

- No online card capture or payment gateway was added.
- Bank account details, taxes, deposit percentages and refund policy were not invented.
- Deposit due stays hidden until the owner records `depositEnabled` and `depositPercent`.
- Payment-recorded and pre-arrival events are defined, but they are not sent until a dedicated settings flag exists.
- Provider acceptance is not treated as guest receipt.
- Isolated tests use fake Resend and WhatsApp providers. Production credentials were not used.
- Production index creation was not run. Isolated databases create the payment and outbox indexes on demand.
- Historical bookings without ledger rows remain unknown. Staff must record payments explicitly.
- `PUBLIC_BOOKING_V2`, Inventory V2 and public rate-plan sales stay off.
