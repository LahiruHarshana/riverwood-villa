# Sections 06–08 — Reservation, Availability, Pricing

## 1. Reservation lifecycle (implementation map)

| Step | Implemented | Evidence |
|------|-------------|----------|
| Availability search | Yes | `GET /api/availability`, `BookingSearch` |
| Room selection | Yes | Client state in `BookingSearch` |
| Check-in / check-out | Yes | Date inputs; server `parseStayDate` UTC normalization |
| Guest count | Yes | Filter `maxGuests` |
| Price calculation | Yes | Server: `pricePerNight * nights`, taxes=0 |
| Guest information | Yes | Name, email, phone, special requests |
| Reservation creation | Yes | `POST /api/bookings` |
| Reference generation | Partial | MongoDB `_id` as `bookingId`; **no human reference** |
| Persistence | Yes | `bookings` collection |
| Inventory allocation | Yes | `roomBlocks` insert per `nightKey` |
| Admin notification | Partial | Meta WhatsApp in booking route; Resend email; CallMeBot route **unused** by main flow |
| Guest notification | Partial | Resend email to guest; no status-change emails |
| Approval | Yes | Admin PATCH `confirmed` |
| Rejection | Partial | Cancel only (`cancelled`) |
| Confirmation | Yes | Status + block `status` sync |
| Modification | **No** | No PATCH for dates/guests |
| Cancellation | Yes | Admin PATCH `cancelled` → blocks `active: false` |
| Room assignment | **No** | |
| Check-in / check-out ops | **No** | |
| No-show | **No** | |
| Payment recording | **No** | `paymentStatus: "unpaid"` set only |
| Refunds | **No** | |
| History / audit | **No** | `updatedAt` only |

## 2. Booking statuses

**Verified enum (stored):** `pending` | `confirmed` | `cancelled`

- Zod on admin PATCH: `confirmed` | `cancelled` only (`app/api/admin/bookings/[id]/route.ts`)
- Create defaults: `pending` (`app/api/bookings/route.ts`)

### State diagram (current)

```mermaid
stateDiagram-v2
  [*] --> pending: POST /api/bookings
  pending --> confirmed: Admin PATCH confirmed
  pending --> cancelled: Admin PATCH cancelled
  confirmed --> cancelled: Admin PATCH cancelled
  cancelled --> [*]: Admin DELETE (optional cleanup)
```

## 3. Inventory rules

| Question | Answer | Evidence |
|----------|--------|----------|
| Which statuses consume inventory? | **pending** and **confirmed** (blocks created active on submit; cancel sets `active: false`) | `bookings/route.ts`, `bookings/[id]/route.ts` |
| Pending holds expire? | **No** | No TTL job |
| Multi-room reservation | **No** | Single `roomId` per booking |
| Multi room types in one booking | **No** | |
| Physical room assignment | **No** | |
| Admin-created booking | **No UI/API** | |
| External source | Partial | `source: "website"` on booking and blocks |
| Edit guest details | **No** | |
| Change dates | **No** | |
| Price frozen at booking? | **Yes** | `pricePerNight`, `subtotal`, `total` on document |
| Cancel restores availability? | **Yes** | `active: false` on blocks |
| Duplicate submission handling | Partial | Unique index may 409 second booking; no idempotency key |

### Booking document fields (create — verified)

Beyond admin-serialized subset:

- `roomObjectId`, `checkInKey`, `checkOutKey`, `nightKeys[]`
- `nights`, `pricePerNight`, `subtotal`, `taxes`, `total`, `currency`
- `paymentMethod`: `pay_at_hotel` | `bank_transfer`
- `paymentStatus`: `"unpaid"`
- `source`: `"website"`
- `whatsappSent`, `createdAt`, `updatedAt`

Admin `Booking` TypeScript type omits payment fields — **UI gap**.

## 4. Availability engine (Section 07)

### Algorithm (plain English)

1. Parse `checkIn` and `checkOut` as **UTC calendar dates** (`YYYY-MM-DD` or ISO).
2. Reject if invalid, `checkOut <= checkIn`, or nights ∉ `[1, 30]`.
3. Build `nightKeys`: each date **d** where `checkIn <= d < checkOut` (checkout day **not** occupied).
4. Load all rooms with `isAvailable: true`.
5. Load `roomBlocks` where `dateKey` in `nightKeys` and `active != false`.
6. Exclude any room that has **any** block on **any** night in range.
7. Filter `status === active` (or unset), `maxGuests >= guests`.
8. Compute `total = pricePerNight * nights` per room.

**Note:** Availability does **not** query `bookings` directly; it assumes all occupancy is reflected in `roomBlocks` (true for website-created bookings).

### Pseudocode

```
nightKeys = dates from checkIn inclusive to checkOut exclusive (UTC)
rooms = find rooms where isAvailable == true
blocks = find roomBlocks where dateKey in nightKeys and active != false
blockedRoomIds = unique blocks.roomId
available = rooms
  .filter(status active)
  .filter(maxGuests >= guests)
  .filter(id not in blockedRoomIds)
return available with total = pricePerNight * len(nightKeys)
```

### Date / overlap behavior

| Topic | Behavior |
|-------|----------|
| Same-day turnover | Allowed: guest A check-out day equals guest B check-in day (night keys exclude checkout day) |
| Time zones | **UTC date keys** only — no property timezone field |
| Past dates | Not explicitly rejected in API (client uses `min=today`) |
| Disabled room | Excluded at query (`isAvailable: true`) |
| Maintenance block | **Only if** `roomBlocks` inserted (no admin UI) |

### Concurrency

**Verified:** `createBookingTransaction` uses `session.withTransaction`, checks existing block, `insertMany` blocks; catches MongoDB **11000** duplicate key → 409.

**Index:** unique on `{ roomId, dateKey }` partial `{ active: true }` (`lib/mongodb.ts`).

### Villa-wide / shared inventory

**Unable to verify business requirement.** Code has **no** “whole villa” product or linked inventory between rooms.

## 5. Pricing (Section 08)

| Capability | Status |
|------------|--------|
| Base price per night | Yes — `rooms.pricePerNight` |
| Per person / child / extra bed | No |
| Weekend / seasonal / date-specific | No |
| Rate plans | No |
| Taxes / service charges | Field exists; always `0` |
| Min/max stay | Only max 30 nights at API |
| CTA / CTD / stop-sell | No |
| Currency | Room + env default `NEXT_PUBLIC_BOOKING_CURRENCY` |
| Server authoritative price | Yes — client sends no price |
| Rounding | `Intl` format, `maximumFractionDigits: 0` |

### Worked example (hypothetical, rules from code)

- Room: Riverside Canopy, `pricePerNight = 95`, currency USD (from seed script)
- Stay: 2026-03-01 → 2026-03-04 (3 nights)
- `subtotal = 95 * 3 = 285`, `taxes = 0`, `total = 285`
- Stored on booking at creation regardless of later admin price edits.

## 6. Client utilities

`lib/firestore/bookings.ts` — `checkRoomAvailability` calls `/api/availability` (not used in primary `BookingSearch` flow).

`getBookingsByDateRange` — client-side filter on loaded bookings (dashboard-style).