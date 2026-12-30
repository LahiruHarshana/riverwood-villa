# Phase 01 — Database Design

**Driver:** MongoDB native. **No Prisma/Mongoose.**  
**Money:** store as integer **minor units** (cents / cents of LKR) + `currency` ISO code to avoid float drift.

## Collection decisions

| Collection | Status | Decision |
|------------|--------|----------|
| `rooms` | **Retain / extend** | RoomType catalog (keep `_id`, `slug`) |
| `roomUnits` | **New** | Physical rooms |
| `villaConfigurations` | **New** | Single (or few) exclusive villa offerings |
| `roomAmenities` | **New** | Amenity catalog + categories |
| `ratePlans` | **New** | Custom rate plans |
| `seasonalRates` | **New** | Date-range season overlays |
| `dailyRates` | **New** | Per day / type / plan overrides |
| `restrictions` | **New** | Min/max stay, CTA/CTD, stop-sell |
| `bookings` | **Retain / extend** | Reservation aggregate |
| `reservationItems` | **New** | Lines under a booking |
| `inventoryNights` | **New** | Authoritative physical room-nights |
| `roomBlocks` | **Retain legacy** | Freeze after cutover; migration source |
| `bookingSettings` | **New** | Singleton settings document |
| `payments` | **New** | Payment ledger |
| `reservationEvents` | **New** | Status/timeline audit |
| `auditLogs` | **Optional later** | Prefer `reservationEvents` + settings change events first |
| `analytics` | **Retain** | Unchanged |

**Not introduced:** separate `guests` collection (guest stays embedded on booking; optional later).

---

## 1. `rooms` (RoomType) — existing + extensions

**Purpose:** Public/admin sellable room type.

| Field | BSON | Required | Default | Notes |
|-------|------|----------|---------|-------|
| `_id` | ObjectId | yes | | Preserve |
| `name` | string | yes | | Public display |
| `internalName` | string | no | | Staff label |
| `slug` | string | yes | | Public URL; unique preferred |
| `category` | string | no | | Free/custom category |
| `description` | string | draft+ | | |
| `shortDescription` | string | no | | |
| `basePriceMinor` | int | publish | | Replaces float `pricePerNight` gradually |
| `pricePerNight` | double | legacy | | Keep until migrated; dual-read |
| `currency` | string | yes | USD | Default currency for base |
| `maxGuests` | int | yes | | Legacy aggregate |
| `maxAdults` | int | no | | |
| `maxChildren` | int | no | | |
| `maxInfants` | int | no | | |
| `bedrooms` | int | no | | |
| `bathrooms` | int | no | | |
| `livingRooms` | int | no | 0 | |
| `sizeValue` | number | no | | |
| `sizeUnit` | string | no | sqm | `sqm` \| `sqft` |
| `smokingPolicy` | string | no | non_smoking | |
| `bedConfiguration` | object | no | | See wizard |
| `bathroomFacilities` | object | no | | |
| `amenityIds` | ObjectId[] | no | [] | |
| `amenities` | string[] | legacy | | Keep for public until migrated |
| `media` | object[] | no | | `{ url, alt, category, isCover, sortOrder }` |
| `images` | string[] | legacy | | Keep |
| `lifecycleStatus` | string | yes | draft | `draft` \| `published` \| `unpublished` \| `archived` |
| `isAvailable` | bool | legacy | | Mapped: published ⇒ true |
| `status` | string | legacy | | `active`/`inactive` mapped |
| `configurationComplete` | bool | no | false | |
| `wizardStep` | int | no | 1 | Resume draft |
| `sortOrder` | int | no | 0 | |
| `createdAt`/`updatedAt` | date | yes | | |

**Publish rule:** Public APIs only return `lifecycleStatus === "published"` (and legacy active mapping during transition).

**Quantity:** **Never** store sellable quantity as independent mutable integer. Derived: `count(roomUnits where roomTypeId and status in_service)`.

---

## 2. `roomUnits` — new

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `roomTypeId` | ObjectId | FK rooms |
| `roomNumber` | string | Unique property-wide |
| `internalName` | string | |
| `floor` | string | |
| `section` | string | |
| `operationalStatus` | enum | `in_service` \| `out_of_service` \| `archived` |
| `notes` | string | |
| `createdAt`/`updatedAt` | date | |

**Indexes:** unique `{ roomNumber: 1 }`; `{ roomTypeId: 1, operationalStatus: 1 }`

**Synthetic example:**

```json
{
  "_id": "ObjectId(...)",
  "roomTypeId": "ObjectId(...)",
  "roomNumber": "R1",
  "internalName": "Riverside Canopy A",
  "floor": "1",
  "section": "Main",
  "operationalStatus": "in_service",
  "notes": "",
  "createdAt": "ISODate",
  "updatedAt": "ISODate"
}
```

---

## 3. `villaConfigurations` — new

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `name` | string | e.g. Entire Villa |
| `slug` | string | Public product slug |
| `includedUnitIds` | ObjectId[] | Physical units exclusive set |
| `excludedUnitIds` | ObjectId[] | Always excluded (staff/storage) |
| `enabled` | bool | |
| `basePriceMinor` | int | Optional villa base |
| `currency` | string | |
| `maxGuests` | int | |
| `description` | string | |
| `media` | object[] | |
| `lifecycleStatus` | enum | same as rooms |
| `createdAt`/`updatedAt` | date | |

Default handling: `includedUnitIds` = all `in_service` units not in `excludedUnitIds` when admin chooses “all sellable rooms”.

---

## 4. `inventoryNights` — new (authority)

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `unitId` | ObjectId | **Inventory key** |
| `roomTypeId` | ObjectId | Denormalized |
| `dateKey` | string | `YYYY-MM-DD` UTC-compatible |
| `type` | enum | `booking` \| `maintenance` \| `owner` \| `hold` |
| `bookingId` | string/ObjectId? | |
| `reservationItemId` | ObjectId? | |
| `active` | bool | |
| `status` | string | mirrors reservation when booking |
| `source` | string | |
| `createdAt`/`updatedAt` | date | |

**Unique:** `{ unitId: 1, dateKey: 1 }` partial `active: true`

---

## 5. `bookings` — extend

Additive fields:

| Field | Type | Notes |
|-------|------|-------|
| `reference` | string | Human ref e.g. `RW-1001` |
| `schemaVersion` | int | 1 legacy, 2 multi-item |
| `bookingMode` | enum | `rooms` \| `entire_villa` |
| `villaConfigurationId` | ObjectId? | |
| `status` | enum | see reservation state machine |
| `paymentStatus` | enum | unpaid / partial / paid / … |
| `currency` | string | Snapshot |
| `exchangeRateToBase` | decimal/string | Snapshot |
| `baseCurrency` | string | |
| `totals` | object | minor units snapshot |
| `pricingSnapshot` | object | immutable quote |
| `guest` | object | name, email, phone, adults, children, infants |
| `source` | enum | website, booking_com, airbnb, … |
| `externalReference` | string? | |
| `externalBookedAt` | date? | |
| `commissionMinor` | int? | |
| `holdExpiresAt` | date? | |
| `confirmationMode` | enum | `manual` \| `automatic` (at create) |
| `checkInTime`/`checkOutTime` | string? | From settings snapshot |
| `specialRequests` | string | |
| `internalNotes` | string | |
| `legacyRoomId` | string? | Original roomId |
| … existing fields retained | | |

Legacy single-room bookings remain valid without `reservationItems` until backfill creates one item.

---

## 6. `reservationItems` — new

| Field | Type |
|-------|------|
| `_id` | ObjectId |
| `bookingId` | ObjectId |
| `roomTypeId` | ObjectId |
| `roomTypeName` | string snapshot |
| `quantity` | int |
| `assignedUnitIds` | ObjectId[] |
| `guests` | { adults, children, infants } |
| `ratePlanId` | ObjectId? |
| `ratePlanName` | string snapshot |
| `nightlyBreakdown` | [{ dateKey, amountMinor, currency }] |
| `lineSubtotalMinor` | int |
| `status` | enum (item-level cancel support) |

---

## 7. `ratePlans` / `dailyRates` / `seasonalRates` / `restrictions`

See `09_RATE_PLANS_AND_PRICING.md` for fields. Summary:

- `ratePlans`: name, code, mealPlan, policies, derivation rules, applicableRoomTypeIds, appliesToEntireVilla, active  
- `dailyRates`: roomTypeId, ratePlanId, dateKey, priceMinor, currency  
- `seasonalRates`: name, date ranges, adjustments  
- `restrictions`: roomTypeId?, ratePlanId?, dateKey or range, minStay, maxStay, cta, ctd, stopSell, roomsToSellCap?

---

## 8. `bookingSettings` — singleton

Document `_id: "default"` (or sole doc). Full field list in `13_BOOKING_SETTINGS_AND_POLICIES.md`.

---

## 9. `payments`

| Field | Type |
|-------|------|
| `bookingId` | ObjectId |
| `amountMinor` | int |
| `currency` | string |
| `method` | pay_at_property \| bank_transfer |
| `status` | recorded \| reversed |
| `paidAt` | date |
| `reference` | string |
| `bankTransferReference` | string? |
| `notes` | string |
| `recordedByUid` | string |
| `createdAt` | date |

---

## 10. `reservationEvents`

Append-only: `{ bookingId, type, fromStatus, toStatus, actorUid, payload, createdAt }`

---

## 11. `roomAmenities`

`{ _id, key, label, category, custom, active, sortOrder }`

Categories: general, bedroom, bathroom, kitchen, food_beverage, media, internet, outdoor, views, accessibility, safety, cleaning, services

---

## ER diagram (target)

```mermaid
erDiagram
  ROOMS ||--o{ ROOM_UNITS : contains
  ROOMS ||--o{ RESERVATION_ITEMS : sold_as
  VILLA_CONFIGURATIONS ||--o{ ROOM_UNITS : includes
  BOOKINGS ||--|{ RESERVATION_ITEMS : has
  BOOKINGS ||--o{ PAYMENTS : has
  BOOKINGS ||--o{ RESERVATION_EVENTS : logs
  ROOM_UNITS ||--o{ INVENTORY_NIGHTS : occupies
  RESERVATION_ITEMS ||--o{ INVENTORY_NIGHTS : allocates
  RATE_PLANS ||--o{ DAILY_RATES : prices
  ROOMS ||--o{ DAILY_RATES : priced
  ROOMS ||--o{ RESTRICTIONS : restricts
  BOOKING_SETTINGS ||--|| BOOKINGS : configures
```

## TypeScript sketches (documentation)

```ts
type LifecycleStatus = "draft" | "published" | "unpublished" | "archived";
type ReservationStatus =
  | "pending" | "confirmed" | "declined" | "expired"
  | "cancelled" | "checked_in" | "checked_out" | "no_show";
type PaymentStatus =
  | "unpaid" | "partially_paid" | "paid"
  | "partially_refunded" | "refunded";
type InventoryNightType = "booking" | "maintenance" | "owner" | "hold";

interface MoneySnapshot {
  currency: "USD" | "LKR";
  amountMinor: number;
  exchangeRateToBase?: string; // decimal string
  baseCurrency: "USD" | "LKR";
}
```

Zod boundaries: parse at API edge; services accept typed domain objects.

## Archive strategy

- Soft lifecycle on rooms/units (`archived`)  
- Inventory nights deactivated, not deleted for audit  
- Cancelled bookings retained  
- Hard delete only for draft rooms with zero bookings/units (admin confirm)