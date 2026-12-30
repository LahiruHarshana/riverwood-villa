# Phase 10 architecture and API

## Architecture

Manual booking reuses the Phase 09 reservation documents, lifecycle defaults and Riverwood Ops UI.

- Domain rules live in `lib/domain/reservations/manual-booking.ts`.
- Request validation uses Zod schemas in `lib/validation/manual-booking.ts`.
- Catalog, preview and atomic create live in `lib/services/manual-booking.ts`.
- V2 allocation helpers that join an existing transaction live in `lib/services/inventory-allocation.ts`.
- Admin authorization uses `requireAdminOrResponse` on every new endpoint.

Preview calculates stay length, restrictions, availability and recorded room or villa prices on the server. Create revalidates the same rules inside a MongoDB transaction.

When Inventory V2 is disabled, create writes `roomBlocks` only. When Inventory V2 is enabled, create writes `inventoryNights` only. The two authorities are not written together.

Confirmation follows booking settings and remains `pending` by default. Payment status is stored as `unpaid`. Taxes and service charges are applied only when settings record them. Deposit and FX remain `null`.

## Admin routes

| Route | Purpose |
| --- | --- |
| `/admin/reservations/new` | Manual booking form |
| `/admin/reservations` | Existing reservation list |
| `/admin/reservations/[id]` | Existing reservation details |
| `/admin/bookings` | Compatibility reservation list |
| `/admin/bookings/[id]` | Compatibility reservation details |

## API

All endpoints require an authenticated admin session. Unauthenticated requests return 401.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/reservations/catalog` | Sources, rooms, payment methods and inventory capability |
| POST | `/api/admin/reservations/preview` | Availability and price preview; no inventory hold |
| POST | `/api/admin/reservations` | Create a manual reservation |
| POST | `/api/admin/reservations` with `preview: true` | Compatibility preview on the create route |

Create requires `confirm: true`, an explicit `priceDecision`, and an `idempotencyKey`. A repeated key with the same payload returns the original reservation. A repeated key with a different payload returns `IDEMPOTENCY_CONFLICT`.

## Error codes

| Code | Status | When |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Invalid dates, guest data, missing adjustment reason or unrecorded price |
| `UNAUTHORIZED` | 401 | Missing admin session |
| `INVENTORY_CONFLICT` | 409 | Selected stay is no longer available |
| `IDEMPOTENCY_CONFLICT` | 409 | Idempotency key reused with a different request |
| `FEATURE_DISABLED` | 503 | Multi-room or entire-villa create while Inventory V2 is disabled |
| `EXCHANGE_RATE_REQUIRED` | 400 | Room or villa currency differs from the quote currency |

## Pricing snapshot

The stored snapshot is immutable and records:

- quoted line items and quoted total
- `priceDecision`
- staff adjustment reason and `actorUid` when an adjustment is recorded
- payable total
- inventory authority
- tax and service state
- `deposit: null` and `fx: null`

Public rate plans are not used for this quote. The snapshot records `pricingSource: "room_base"` and `publicRatePlansActivated: false`.
