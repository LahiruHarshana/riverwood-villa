# Phase 01 — Room Management Specification

## Concepts (must stay separate)

| Concept | Meaning |
|---------|---------|
| Publication status | `lifecycleStatus`: draft / published / unpublished / archived — **public visibility** |
| Physical operational status | Per-unit `operationalStatus`: in_service / out_of_service / archived |
| Date-specific availability | Free vs blocked unit-nights in `inventoryNights` |
| Inventory quantity | Count of `in_service` units for a type — **derived**, not free-typed |

## Legacy compatibility

| Legacy field | Mapping |
|--------------|---------|
| `isAvailable: true` + `status: active` | `lifecycleStatus: published` |
| `isAvailable: false` / `inactive` | `unpublished` (or archived if admin chooses) |
| Missing lifecycle | Infer published if publicly listed today |
| Public filter | `lifecycleStatus === "published"` OR legacy available during dual-read |

Draft/unpublished/archived **never** appear on public site.

## Room types list (admin)

**Route:** `/admin/rooms`

Columns/cards: thumbnail, name, unit count, max guests, bed summary, base price + currency, lifecycle badge, configuration %, actions.

**Actions:** Add, Edit, Duplicate, Manage units, Photos, Amenities, Pricing shortcut, Preview, Publish, Unpublish, Archive.

**Search / filter / sort:** name, status, incomplete config, price.

## Physical rooms

**Route:** `/admin/rooms/[id]/units` and `/admin/rooms/units` (all units)

Operations:

| Action | Rules |
|--------|-------|
| Add unit | Unique `roomNumber`; increments derived quantity |
| Edit number | Uniqueness check |
| Move type | Only if no future active inventory nights; else require clear/reassign |
| Out of service | No new allocations; existing future bookings need reassignment workflow |
| Archive | Same as out of service + hidden from default lists |
| Maintenance / owner block | Create `inventoryNights` type maintenance/owner — not a fake quantity change |
| Reduce quantity | **Delete/archive units** only; if future bookings on unit → **block** with list of conflicts |

Never allow `quantity` field to disagree with unit count.

## Duplicate room type

Copies catalog fields, amenities, media URLs (shared refs), rate plan links; **does not** copy units or inventory; new draft slug suffix `-copy`.

## Entire villa configuration

**Route:** `/admin/villa` — see `05_ENTIRE_VILLA_BOOKING_LOGIC.md`.

## Amenities catalog

**Route:** `/admin/amenities` — CRUD categories; room types reference `amenityIds`; legacy string amenities remain until migration.