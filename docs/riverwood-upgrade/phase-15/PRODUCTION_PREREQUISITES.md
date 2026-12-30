# Phase 15 production prerequisites and owner decisions

Production activation is blocked. The following remain owner decisions or operational prerequisites.

## Flags that must stay off

- `PUBLIC_BOOKING_V2`
- `INVENTORY_V2`
- `PUBLIC_RATE_PLANS`
- `INVENTORY_V2_PRODUCTION_CUTOVER`

Public production traffic continues to use `GET /api/availability` and `POST /api/bookings`.

## Required before any later cutover

- Owner-operated MongoDB backup of rooms, bookings, roomBlocks and analytics
- Approved physical room map and real room numbers
- Explicit mapping approval; no invented numbers
- Production index creation in a maintenance window
- Check-in and check-out times
- Live rates, seasons and restrictions
- Tax, service charge, deposit and cancellation policy
- Child age thresholds if child pricing is used
- Pending hold duration before auto-expiry
- USD/LKR exchange-rate source
- Bank transfer instructions
- Dedicated payment-recorded and pre-arrival notification settings
- Confirmation that automatic public confirmation stays off unless the owner enables it

## Not done in Phase 15

- Production data access
- Production migration
- Deployment
- Git push
- Phase 16
