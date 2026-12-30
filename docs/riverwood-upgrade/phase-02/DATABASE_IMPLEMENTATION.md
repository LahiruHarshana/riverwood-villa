# Phase 02 — Database Implementation

## Retained collections

`rooms`, `bookings`, `roomBlocks`, `analytics` — legacy indexes unchanged (`ensureMongoIndexes` in `lib/mongodb.ts`).

## New collections (V2)

| Collection | Purpose |
|------------|---------|
| `roomUnits` | Physical rooms |
| `villaConfigurations` | Exclusive villa product |
| `inventoryNights` | Authoritative unit-night inventory |
| `reservationItems` | Multi-room lines (foundation) |
| `reservationEvents` | Timeline events |
| `bookingSettings` | Singleton settings (`_id: "default"`) |
| `idempotencyKeys` | Create/allocate idempotency |
| `payments` / `roomAmenities` | Names reserved; minimal usage in Phase 02 |

## Critical index

```
inventoryNights: { unitId: 1, dateKey: 1 } unique
partialFilterExpression: { active: true }
name: uniq_active_unitId_dateKey
```

Supporting indexes: date/type lookups, reservationId, holdExpiresAt, roomUnits.normalizedRoomNumber unique, etc.

**Created by:** `ensureInventoryV2Indexes(db)` in `lib/db/inventory-indexes.ts`  
**Not** called from app boot while V2 disabled.

## RoomType extensions (optional fields on `rooms`)

`lifecycleStatus`, `internalName`, `category`, size fields, occupancy splits, `bedConfiguration`, `media`, `schemaVersion`, `version`, archive timestamps — additive only.

## Slug uniqueness

Duplicate slug validation helper for new writes (`assertSlugAvailableForWrite`). **No** unique slug index created on unverified legacy data.