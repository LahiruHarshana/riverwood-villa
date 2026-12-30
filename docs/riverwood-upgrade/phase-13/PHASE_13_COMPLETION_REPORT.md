# Phase 13 completion report

Phase 13 upgraded the guest booking path behind an explicit gate. Production guest behavior stays on the legacy request-to-book flow. Nothing was deployed or pushed.

## Implementation

- `PUBLIC_BOOKING_V2` defaults to false and is separate from Inventory V2
- `GET /api/booking/config` reports gates, authority, payment methods and unavailable products
- `POST /api/quotes` returns a versioned, expiring server quote
- Gated `BookingSearch` supports adults, children, nightly breakdown, Pay at property, bank transfer and pending outcome copy
- Multi-room and entire-villa options are visible but not sellable while Inventory V2 is off
- Legacy `POST /api/bookings` remains compatible for current clients
- Submit rechecks inventory, price, currency and settings; browser totals are ignored
- Idempotent retries and concurrent conflicts do not create a partial booking
- Historical booking prices stay immutable snapshots
- Automatic public confirmation stays off
- Public rate-plan sales stay off unless a plan is explicitly public-enabled and the sales gate is on

Inventory V2 and public rate-plan sales remain disabled in production.

## Verification

See `TEST_RESULTS.md`, `SCREENSHOT_INDEX.md` and `VISUAL_QA_REPORT.md`.
