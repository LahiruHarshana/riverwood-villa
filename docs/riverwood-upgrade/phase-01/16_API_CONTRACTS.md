# Phase 01 — API Contracts

## Auth

| Surface | Auth |
|---------|------|
| Public booking/availability/rooms | None |
| Admin APIs | Firebase `verifyIdToken` via `__session` |
| Session create/logout | Existing |

## Retain & extend

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/rooms` | Published types only |
| GET | `/api/availability` | Uses availability service; multi-room + villa |
| POST | `/api/bookings` | Multi-item; idempotency-Key header recommended |
| GET/POST/PATCH/DELETE | `/api/admin/rooms*` | Extend schema |
| GET/PATCH/DELETE | `/api/admin/bookings*` | Alias or redirect to reservations |
| GET | `/api/admin/analytics` | Unchanged |

## New admin endpoints (representative)

| Method | Path | Purpose | Tx |
|--------|------|---------|----|
| GET/POST | `/api/admin/room-units` | Units CRUD | |
| PATCH/DELETE | `/api/admin/room-units/[id]` | | |
| GET/PUT | `/api/admin/villa` | Villa config | |
| GET/POST | `/api/admin/amenities` | Catalog | |
| GET/POST | `/api/admin/rate-plans` | | |
| PATCH | `/api/admin/rate-plans/[id]` | | |
| GET/PUT | `/api/admin/daily-rates` | Bulk upsert | |
| GET/PUT | `/api/admin/restrictions` | Bulk | |
| GET | `/api/admin/availability-grid` | Calendar data | |
| POST | `/api/admin/inventory/blocks` | Maintenance/owner | yes |
| DELETE | `/api/admin/inventory/blocks/[id]` | Release | yes |
| GET | `/api/admin/reservations` | List | |
| POST | `/api/admin/reservations` | Manual create | yes |
| GET/PATCH | `/api/admin/reservations/[id]` | Detail/modify | yes |
| POST | `/api/admin/reservations/[id]/assign` | Units | yes |
| POST | `/api/admin/reservations/[id]/payments` | Record payment | |
| GET | `/api/admin/calendar` | Timeline | |
| GET/PUT | `/api/admin/settings/booking` | Settings | |
| POST | `/api/admin/quotes` | Preview price | |
| POST | `/api/cron/expire-holds` | Secured cron | yes |

## Error codes

`VALIDATION_ERROR` 400, `UNAUTHORIZED` 401, `NOT_FOUND` 404, `INVENTORY_CONFLICT` 409, `PRICE_CHANGED` 409, `EXCHANGE_RATE_REQUIRED` 400, `PUBLISH_INCOMPLETE` 422.

## Idempotency

`POST /api/bookings` and admin create: header `Idempotency-Key`; store key → bookingId for 24h.

## Services (shared)

`stayDates`, `roomCatalog`, `physicalInventory`, `availability`, `allocation`, `villaAllocation`, `pricing`, `currency`, `reservations`, `bookingSettings`, `payments`, `reservationEvents`, `notifications`.

## Example: POST `/api/bookings` (v2)

```json
{
  "bookingMode": "rooms",
  "checkIn": "2026-08-01",
  "checkOut": "2026-08-04",
  "currency": "USD",
  "paymentMethod": "pay_at_property",
  "guest": { "name": "...", "email": "...", "phone": "..." },
  "items": [
    { "roomTypeId": "...", "quantity": 2, "ratePlanId": "...", "guests": { "adults": 2, "children": 0, "infants": 0 } }
  ],
  "quoteId": "..."
}
```

Legacy body with single `roomId` still accepted → normalized to one item.