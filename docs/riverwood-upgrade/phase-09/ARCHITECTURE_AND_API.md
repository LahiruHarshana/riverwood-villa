# Phase 09 architecture and API changes

## Architecture

Reservation operations sit on the existing booking documents and the Phase 04–08 inventory, restriction and pricing services.

- List and detail serialization live in `lib/domain/reservations/compatibility.ts` and `lib/services/reservations.ts`.
- List query parsing lives in `lib/domain/reservations/list-query.ts`.
- Request validation uses Zod schemas in `lib/validation/reservations.ts`.
- Admin authorization uses `requireAdminOrResponse` on every new reservation endpoint.
- Isolated databases may create reservation indexes. Production index creation is skipped.

When Inventory V2 is disabled, live availability authority remains `roomBlocks`. `inventoryNights` is used only when V2 is enabled. The two authorities are not mixed in a single modification.

## Admin routes

| Route | Purpose |
| --- | --- |
| `/admin/bookings` | Reservation list |
| `/admin/reservations` | Alias of the reservation list |
| `/admin/bookings/[id]` | Reservation details |
| `/admin/reservations/[id]` | Alias of reservation details |

## API

All endpoints require an authenticated admin session. Unauthenticated requests return 401.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/reservations` | Paginated list with search, filters and sorting |
| GET | `/api/admin/reservations/[id]` | Reservation detail, items, payments and events |
| PATCH | `/api/admin/reservations/[id]` | Update guest details |
| POST | `/api/admin/reservations/[id]/transition` | Lifecycle status change |
| POST | `/api/admin/reservations/[id]/notes` | Append an internal note |
| POST | `/api/admin/reservations/[id]/modify` | Preview or apply a date/room change |
| GET | `/api/admin/reservations/[id]/assign?itemId=` | Eligible physical units |
| POST | `/api/admin/reservations/[id]/assign` | Assign physical units |
| GET | `/api/admin/reservations/[id]/events` | Activity history |
| GET | `/api/admin/bookings` | Compatibility list used by older admin clients |
| GET/PATCH | `/api/admin/bookings/[id]` | Compatibility detail and confirmed/cancelled transition |

List query parameters: `q`, `status`, `source`, `arrivalFrom`, `arrivalTo`, `departureFrom`, `departureTo`, `view`, `sort`, `order`, `page`, `pageSize`.

Missing payment status, payment method, source and outstanding balance serialize as `Not recorded`. Historical totals and `pricingSnapshot` are returned as stored.

## Compatibility

Legacy bookings without `reservationItems` receive one synthetic item derived from the booking room fields. Assigned units stay empty unless stored. Multi-unit or entire-villa date changes are rejected while Inventory V2 is disabled.
