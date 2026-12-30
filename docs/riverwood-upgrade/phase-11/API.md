# Phase 11 API

## Architecture

The reservation timeline reads the currently active inventory authority through existing services.

- Domain placement, overlap packing, colors and labels live in `lib/domain/reservations/timeline.ts`.
- Query validation uses Zod in `lib/validation/reservation-timeline.ts`.
- Range loading lives in `lib/services/reservation-timeline.ts`.
- Admin authorization uses `withAdminReservationDb` on every calendar endpoint.
- Date changes reuse `previewReservationModification` and `applyReservationModification`.

The client ignores stale responses with a request sequence so a slower earlier range cannot replace a newer selected range. The payload also returns a `rangeToken` for the requested start date, view and filters.

## Admin routes

| Route | Purpose |
| --- | --- |
| `/admin/reservations/calendar` | Operational reservation timeline |
| `/admin/reservations/new` | Manual booking form, including calendar date prefill |
| `/admin/reservations/[id]` | Existing reservation details |
| `/admin/rates/calendar` | Existing Rates & Availability Calendar |

## API

All endpoints require an authenticated admin session. Unauthenticated requests return 401.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/reservations/calendar` | Bounded reservation timeline for the requested range |
| GET | `/api/admin/calendar` | Compatibility alias of the reservation timeline |
| POST | `/api/admin/reservations/[id]/modify/preview` | Existing date-change preview |
| POST | `/api/admin/reservations/[id]/modify` | Existing atomic date-change commit |

## Query

| Parameter | Rules |
| --- | --- |
| `startDate` | Optional `YYYY-MM-DD`. Defaults to today in the property timezone |
| `view` | `day` (1), `week` (7) or `multiweek` (14). Default `multiweek` |
| `roomTypeId` | Optional room type filter |
| `status` | Optional `pending`, `confirmed` or `checked_in` |
| `source` | Optional booking source |
| `q` | Optional guest or reference search, max 120 characters |

The service queries only the requested date range. It does not issue one query per calendar cell. Isolated databases receive `idx_bookings_timeline_range` on `{ status, checkIn, checkOut }`. Legacy block reads use the existing `roomBlocks` date indexes. Inventory night reads use the existing `inventoryNights` date indexes.

## Response states

The payload returns explicit rows and bars for:

- `legacy_room_type`
- `physical_unit`
- `unmapped_room_type`
- `villa_band`
- reservation, hold and block bars
- display states `pending_hold`, `confirmed`, `checked_in`, `maintenance`, `owner_block`, `legacy_block`, `legacy_unassigned`, `unmapped` and `simulated`

`inventoryAuthority` is `roomBlocks` while Inventory V2 is disabled and `inventoryNights` while it is enabled.

## Actions

| Action | Behavior |
| --- | --- |
| Open reservation | Drawer plus link to the existing detail page |
| Create booking | Empty cell opens `/admin/reservations/new` with selected dates |
| Change dates | Preview, explicit pricing decision, confirm, then atomic modify |
| Drag-to-move | Disabled while Inventory V2 is off |

A failed or conflicting date change leaves the original stay and allocation unchanged. Confirm stays disabled until preview succeeds.

## Error codes

| Code | Status | When |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Invalid date, view or filter |
| `UNAUTHORIZED` | 401 | Missing admin session |
| `INVENTORY_CONFLICT` | 409 | Requested date change overlaps existing inventory |
