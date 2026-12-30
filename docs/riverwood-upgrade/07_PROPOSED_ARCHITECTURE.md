# Section 13 — Recommended Future Architecture

**Scope:** Proposal only — not implemented in Phase 00.

## Design principles

1. **Retain** MongoDB and Next.js monolith for operational simplicity.  
2. **Extend** existing `rooms`, `bookings`, `roomBlocks` before replacing.  
3. **Separate** sellable catalog (room type) from physical inventory (units) for a small villa with named rooms.  
4. **Centralize** stay-date math and inventory in server modules used by public API, admin API, and future calendar.

## Entity strategy

| Concept | Recommendation |
|---------|----------------|
| Property | **Introduce** lightweight `properties` (single doc for Riverwood) for future multi-site — optional Phase 2 |
| RoomType | **Extend** current `rooms` document OR rename conceptually; add `inventoryMode: "single" \| "quantity" \| "units"` |
| RoomUnit | **Introduce** `roomUnits` for physical rooms (number, floor, status) — link optional at confirm |
| RoomAmenity | **Start** with normalized collection or enum table; migrate from string arrays |
| BedConfiguration | **Introduce** embedded on RoomType when needed |
| RoomMedia | **Retain** `images[]`; optional metadata subdocuments |
| RatePlan | **Introduce** `ratePlans` (refundable, breakfast, etc.) |
| RoomRate / DailyRate | **Introduce** `dailyRates` keyed by `roomTypeId` + `dateKey` with fallback to base price |
| AvailabilityRestriction | **Introduce** minLOS, CTA, CTD, stopSell on date ranges |
| Inventory | **Keep** `roomBlocks`; add `type: booking \| maintenance \| hold \| owner` |
| Reservation | **Retain** `bookings`; add `items[]` when multi-room needed |
| ReservationItem | Future — one per room type line |
| RoomAssignment | **Introduce** on confirm: `assignedUnitId` |
| Guest | **Introduce** optional `guests` collection; link from booking |
| Payment | **Introduce** `payments` subdocs or collection |
| ReservationHistory | **Introduce** append-only events |
| Notification | Queue table optional later |
| AuditLog | Admin mutations |

## Current vs proposed ER (high level)

```mermaid
erDiagram
  PROPERTY ||--o{ ROOM_TYPE : owns
  ROOM_TYPE ||--o{ ROOM_UNIT : has
  ROOM_TYPE ||--o{ DAILY_RATE : priced
  RATE_PLAN ||--o{ DAILY_RATE : applies
  BOOKING ||--|{ BOOKING_LINE : contains
  BOOKING_LINE }o--|| ROOM_TYPE : books
  BOOKING_LINE }o--o| ROOM_UNIT : assigned
  BOOKING ||--o{ PAYMENT : has
  BOOKING ||--o{ RESERVATION_EVENT : logs
  ROOM_TYPE ||--o{ ROOM_BLOCK : inventory
  BOOKING ||--o{ ROOM_BLOCK : generates

  ROOM_TYPE {
    ObjectId _id
    string slug
    string inventoryMode
  }

  ROOM_UNIT {
    ObjectId _id
    string roomNumber
    string status
  }

  DAILY_RATE {
    string dateKey
    number price
    ObjectId roomTypeId
  }

  BOOKING {
    ObjectId _id
    string status
    string guestId
  }
```

## Inventory strategy for a small villa

| Approach | Fit for Riverwood |
|----------|-------------------|
| Quantity-based (current) | Works if **one MongoDB room = one physical room**; misleading if multiple identical units |
| Physical-room allocation | Best when each bedroom has a number and staff assign at check-in |
| Hybrid | **Recommended:** RoomType for marketing + 1..n RoomUnits; default sell 1 unit per type until quantity > 1 |

**Trade-offs:**

- Quantity-only: fastest migration, weak assignment and maintenance per unit.  
- Physical units: clearer ops, more admin UI, migration needs room map from owner.  
- Hybrid: moderate complexity; map existing `rooms` 1:1 to types and auto-create one unit each.

## Preserve backward compatibility

| Asset | Approach |
|-------|----------|
| Existing bookings | Keep documents; map `roomId` → `roomTypeId` |
| `roomBlocks` | Keep; add optional `unitId` nullable |
| Public slugs | Unchanged on `rooms.slug` |
| URLs | `/rooms/[slug]` unchanged |
| API contracts | Version or additive fields on JSON responses |
| Media URLs | No move required |
| Prices on old bookings | Keep snapshots |

## Application layering (proposed)

```
app/api/*  →  lib/services/inventory.ts
              lib/services/pricing.ts
              lib/services/reservations.ts
              lib/auth/require-admin.ts (verifyIdToken)
```

## Firebase / Firestore

- **Retain** Firebase Authentication.  
- **Do not** move operational data back to Firestore unless required.  
- Consider removing unused `getAdminDb` exports or document as auth-only to avoid confusion.

## Feature flags (recommended)

- `INVENTORY_V2`, `RATE_CALENDAR`, `MANUAL_BOOKING` for staged rollout.