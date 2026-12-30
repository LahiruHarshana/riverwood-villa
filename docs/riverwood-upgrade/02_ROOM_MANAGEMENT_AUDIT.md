# Section 04 — Room Management Deep Audit

## Conceptual model (verified)

Each record in MongoDB collection `rooms` (name overridable via `MONGODB_ROOMS_COLLECTION`) represents **one sellable room listing** — effectively a **room type / category with implicit quantity of 1**.

There is **no**:

- `quantity` field  
- Physical room number  
- Room unit entity  
- Parent “property” entity in database  

**Verified:** Creating a booking blocks **the entire listing** for each night in the stay (`roomId` string on `roomBlocks`).

## TypeScript client model

`lib/firestore/rooms.ts` — `Room` type (admin/client):

| Field | TS type | Required | Notes |
|-------|---------|----------|-------|
| id | string | yes | MongoDB `_id` hex |
| name | string | yes | |
| slug | string | yes | Public URL `/rooms/[slug]` |
| description | string | yes | |
| shortDescription | string? | no | **DB + seed supported; admin form does not edit** |
| pricePerNight | number | yes | |
| currency | string? | no | Default from env at create |
| maxGuests | number | yes | |
| bedrooms | number | yes | |
| bathrooms | number | yes | |
| amenities | string[] | yes | Free-text tags |
| images | string[] | yes | URLs (Cloudinary or `/public` paths) |
| isAvailable | boolean | yes | Maps to `status` active/inactive |
| status | string? | no | `active` / `inactive` |
| sortOrder | number? | no | **Not in admin form**; used in listings |
| createdAt | Date | yes | |

### Zod validation (admin API)

`app/api/admin/rooms/route.ts` and `[id]/route.ts` — `roomSchema`:

- Requires: `name`, `slug`, `description`, `pricePerNight`, `maxGuests`, `bedrooms`, `bathrooms`
- Defaults: `amenities: []`, `images: []`, `isAvailable: true`
- On create: sets `currency` from `NEXT_PUBLIC_BOOKING_CURRENCY`, `status` from `isAvailable`, timestamps

`components/admin/RoomForm.tsx` adds stricter UI rules (e.g. description min 20 chars, price min 1).

### MongoDB document fields (inferred complete set from serializers + booking flow)

| Field | Type | Set by | Validation |
|-------|------|--------|------------|
| _id | ObjectId | MongoDB | |
| name | string | Admin | min length 1 |
| slug | string | Admin | min length 1; **no unique index in code** |
| description | string | Admin | |
| shortDescription | string | Seed / manual DB | Not in POST schema |
| pricePerNight | number | Admin | ≥ 0 API; ≥ 1 UI |
| currency | string | Env on create | |
| maxGuests | number | Admin | int ≥ 1 |
| bedrooms | number | Admin | int ≥ 1 |
| bathrooms | number | Admin | int ≥ 1 |
| amenities | string[] | Admin | |
| images | string[] | Admin | |
| isAvailable | boolean | Admin | |
| status | string | Derived | `active` if available |
| sortOrder | number | Seed | Default 0 |
| createdAt | Date | Server | |
| updatedAt | Date | Server | |

## Capability matrix

### Room identity

| Feature | Status | Evidence |
|---------|--------|----------|
| Room name | Fully implemented | Room form + API |
| Category / type | Partial | Only implicit via `name`; no taxonomy |
| Unique room number | Missing | — |
| Slug | Fully implemented | `slug` field, `getPublicRoomBySlug` |
| Internal ID | ObjectId | |
| Descriptions | Implemented | `description`; `shortDescription` read-only in admin UI |

### Room inventory

| Feature | Status |
|---------|--------|
| Multiple units per type | **Missing** (1:1 listing:inventory) |
| Physical units | Missing |
| Quantity | Missing |
| Out-of-order / maintenance | **Partial** — only global `isAvailable` / inactive |
| Per-date blocks | **Schema only** (`roomBlocks`); no admin UI for maintenance type |
| Archive | Partial — `inactive` + hide from public (`isAvailable: false`) |
| Delete | Hard delete | `DELETE /api/admin/rooms/[id]` — **no booking guard** |

### Room configuration

| Feature | Status |
|---------|--------|
| Size (sqm) | Missing |
| Bed types / counts | **Partial** — only aggregate `bedrooms`; amenities free-text |
| Adult/child/infant split | Missing — only `maxGuests` |
| Accessibility | Missing structured fields |

### Facilities

| Feature | Status |
|---------|--------|
| Amenities list | Implemented (unstructured strings) |
| Amenity categories | Missing |
| Smoking policy | Missing |

### Media

| Feature | Status |
|---------|--------|
| Multiple images | Implemented |
| Ordering | Array order in MongoDB |
| Delete/replace | UI remove + upload |
| Alt text | Static pattern in public pages |
| Cloudinary cleanup | **Not implemented** — remove from array only |

### Lifecycle

| Action | Behavior |
|--------|----------|
| Create | INSERT room; public if `isAvailable` && `status` active |
| Edit | PATCH fields; toggling availability updates `status` |
| Duplicate | Missing |
| Draft/publish | Missing — binary available flag |
| Delete | Removes room document; **bookings retain** `roomId` / `roomName` snapshots |

## Admin and public usage

| Field | Admin | Public |
|-------|-------|--------|
| name, slug, description | Form | Detail, SEO, JSON-LD |
| pricePerNight | Form | Listing, availability total |
| images | Cloudinary | Gallery, cards |
| amenities | Tags | Lists, schema.org |
| isAvailable | Checkbox | Filters on `getPublicRooms` / availability |

## Seed data reference

`scripts/seed-rooms.js` defines **12 sample rooms** (synthetic marketing data) with `shortDescription`, `sortOrder`, static `/villa/*` images. **Not verified** whether production DB matches seed.

## Impact on reservations when admin changes rooms

| Admin action | Reservation impact |
|--------------|-------------------|
| Price change | **No effect** on existing bookings (snapshot `pricePerNight`, `total` on booking doc) |
| Disable room | New bookings rejected; existing blocks remain |
| Delete room | Bookings unchanged; `roomId` may dangle; availability uses missing room only if bookings reference it |
| Slug change | **Breaks** old URLs unless redirected (no redirect logic in code) |

## Files reference

| Concern | Path |
|---------|------|
| Types / client API | `lib/firestore/rooms.ts` |
| Public serialization | `lib/public-rooms.ts` |
| Admin API | `app/api/admin/rooms/route.ts`, `[id]/route.ts` |
| Public API | `app/api/rooms/route.ts` |
| Admin UI | `app/admin/rooms/*`, `components/admin/RoomForm.tsx`, `RoomCard.tsx` |
| Public UI | `components/rooms/PublicRoomsSection.tsx`, `app/rooms/[slug]/page.tsx` |