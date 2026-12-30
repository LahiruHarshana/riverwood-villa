# Section 05 — Database Architecture Audit

**Technology:** MongoDB (native driver). **No migrations framework** in repository — indexes ensured at runtime via `ensureMongoIndexes()` (`lib/mongodb.ts`).

**Environment (names only):**

- `MONGODB_URI` / `MONGO_URI`
- `MONGODB_DB_NAME` (default parsed from URI or `riverwood-villa`)
- `MONGODB_ROOMS_COLLECTION` (default `rooms`)

## Collections (verified in code)

| Collection | Purpose |
|------------|---------|
| `rooms` (configurable name) | Sellable room listings |
| `bookings` | Reservation requests and confirmations |
| `roomBlocks` | Per-night inventory holds and block metadata |
| `analytics` | Daily page view counts (`date`, `count`) |

**Not found:** guests, rates, rate_plans, payments, users (in MongoDB), audit_logs, categories, room_units.

## Entity: `rooms`

See `02_ROOM_MANAGEMENT_AUDIT.md` field table.

**Indexes (created in `ensureMongoIndexes`):**

- `{ sortOrder: 1, createdAt: -1 }`
- `{ isAvailable: 1, status: 1, sortOrder: 1 }`

**Constraints:** No unique index on `slug` in code (duplicate slugs possible).

## Entity: `bookings`

| Field | Type | Notes |
|-------|------|-------|
| _id | ObjectId | Primary key; exposed as booking ID |
| roomId | string | Stringified room `_id` |
| roomObjectId | ObjectId | Denormalized |
| roomName | string | Snapshot |
| guestName, guestEmail, guestPhone | string | |
| checkIn, checkOut | Date | |
| checkInKey, checkOutKey | string | `YYYY-MM-DD` |
| nightKeys | string[] | Occupied nights |
| guests | number | |
| nights | number | |
| pricePerNight, subtotal, taxes, total | number | Snapshot |
| currency | string | |
| paymentMethod | string | enum at create |
| paymentStatus | string | e.g. `unpaid` |
| status | string | pending / confirmed / cancelled |
| source | string | `website` |
| specialRequests | string | |
| whatsappSent | boolean | |
| createdAt, updatedAt | Date | |

**Indexes:**

- `{ createdAt: -1 }`
- `{ status: 1, createdAt: -1 }`
- `{ roomId: 1, createdAt: -1 }`
- `{ checkIn: 1, status: 1 }`

**Relationships:** Logical FK `roomId` → `rooms._id`. **No MongoDB foreign key enforcement.**

## Entity: `roomBlocks`

| Field | Type | Notes |
|-------|------|-------|
| roomId | string | |
| roomObjectId | ObjectId | |
| roomName | string | |
| bookingId | string | |
| bookingObjectId | ObjectId | |
| dateKey | string | `YYYY-MM-DD` (UTC) |
| type | string | `booking` on create |
| status | string | Mirrors booking status on update |
| active | boolean | `false` when cancelled |
| source | string | |
| createdAt, updatedAt | Date | |

**Indexes:**

- `{ dateKey: 1, active: 1 }`
- `{ roomId: 1, dateKey: 1 }` **unique** partial filter `{ active: true }`

**Inferred types not in create path:** maintenance blocks could use same collection with different `type` — **not implemented**.

## Entity: `analytics`

| Field | Type |
|-------|------|
| date | string (`YYYY-MM-DD`) |
| count | number |
| updatedAt | Date |

Updated by `POST /api/analytics/view` with `$inc`.

## ER diagram (current)

```mermaid
erDiagram
  ROOMS ||--o{ BOOKINGS : "roomId references"
  BOOKINGS ||--|{ ROOM_BLOCKS : "bookingId"
  ROOMS ||--o{ ROOM_BLOCKS : "roomId"

  ROOMS {
    ObjectId _id PK
    string slug
    string name
    number pricePerNight
    number maxGuests
    boolean isAvailable
    string status
  }

  BOOKINGS {
    ObjectId _id PK
    string roomId FK
    string status
    date checkIn
    date checkOut
    string_array nightKeys
    number total
  }

  ROOM_BLOCKS {
    string roomId FK
    string bookingId FK
    string dateKey
    boolean active
    string type
  }

  ANALYTICS {
    string date PK
    number count
  }
```

## Schema evolution and compatibility

- **Additive changes** are compatible with current deploy pattern (no versioned migrations).
- **Historical bookings** depend on denormalized `roomName`, price fields, and `roomBlocks`.
- **Firestore** client SDK initialized (`lib/firebase.ts`) but **not** used for these entities.
- Record counts / production distribution: **Unable to verify** (no DB access in audit).

## Data ownership

| Data | Owner module |
|------|----------------|
| Room content | Admin rooms API |
| Inventory nights | Booking create + admin status PATCH |
| Guest PII | Booking documents only |
| Page views | Analytics API |

## Duplication

- `roomName` on booking and blocks  
- `roomObjectId` + `roomId` string  
- Price on room and snapshot on booking  