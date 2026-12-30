# Phase 15 readiness

Phase 14 delivered the admin payment ledger and notification outbox. Phase 15 was not started.

The Phase 01 roadmap places QA and public visual regression in Phase 15, then production cutover in Phase 16.

Phase 15 can begin from this payments and notifications foundation after owner review.

Still blocked for production:

- `PUBLIC_BOOKING_V2`
- Inventory V2
- Public rate-plan sales
- Automatic public confirmation
- Owner-approved live prices, ages, taxes, deposits, FX and bank details
- Dedicated payment-recorded and pre-arrival notification settings
- Production deployment
- Production index creation

Public production traffic continues to use the legacy `/api/availability` and `/api/bookings` path while the public booking gate stays off.
