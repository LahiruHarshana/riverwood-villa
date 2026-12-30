# Phase 07B API reference

All routes require verified admin authorization. Public booking APIs are unchanged.

## Seasonal rates

- `GET /api/admin/seasonal-rates`
- `POST /api/admin/seasonal-rates`
- `GET /api/admin/seasonal-rates/:id`
- `PATCH /api/admin/seasonal-rates/:id`

Writes use Zod validation, version checks and audit events.

## Weekend pricing

- `GET /api/admin/weekend-pricing`
- `PUT /api/admin/weekend-pricing`

## Daily overrides

- `GET /api/admin/daily-overrides`
- `POST /api/admin/daily-overrides`
- `DELETE /api/admin/daily-overrides`

Range writes and removals require `confirmBulk: true`.

## Occupancy pricing

- `GET /api/admin/occupancy-pricing`
- `POST /api/admin/occupancy-pricing`
- `GET /api/admin/occupancy-pricing/:id`
- `PATCH /api/admin/occupancy-pricing/:id`

## Preview

- `POST /api/admin/pricing/preview`

Returns nightly breakdown, stay subtotal, configured fees, deposit and totals. Missing FX rejects the affected quote. Preview reports inventory write deltas, which remain zero.
