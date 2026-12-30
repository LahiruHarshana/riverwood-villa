# Phase 01 — Shared Inventory Engine

## Problem with current index

Existing unique partial index (`lib/mongodb.ts`):

```
{ roomId: 1, dateKey: 1 } unique where active: true
```

This allows **only one active block per room type per night**. Multiple physical units under one type **cannot** coexist while this index remains the authority.

Adding `unitId` to documents **without** replacing the unique key still causes the second unit’s night to collide on `roomId+dateKey`.

## Recommended approach (selected)

**New authoritative collection: `inventoryNights`**

| Decision | Choice |
|----------|--------|
| Approach | Versioned physical inventory collection |
| Why not mutate `roomBlocks` in place | Dual writers + index swap on live collection is higher risk; legacy readers can keep using `roomBlocks` until cutover |
| Inventory identity | **`(unitId, dateKey)`** for physical nights |
| Villa / multi-room | Multiple `inventoryNights` docs in one transaction |
| Legacy | Backfill `inventoryNights` from `roomBlocks` after unit mapping; then stop writing `roomBlocks` |

`roomBlocks` becomes **legacy/read-only** after cutover (retain for audit) or soft-deprecated.

## Inventory identity

| Concept | Identity |
|---------|----------|
| Physical room | `roomUnits._id` (`unitId`) |
| Occupied / blocked night | `inventoryNights` unique on `(unitId, dateKey)` when `active: true` |
| Room type | `rooms._id` (`roomTypeId`) — catalog only, **not** inventory key |
| Entire villa night | Set of all included `unitId` nights for that `dateKey` |

## Proposed indexes (`inventoryNights`)

```
// Authority — prevents double booking of a physical room-night
{ unitId: 1, dateKey: 1 } unique, partialFilterExpression: { active: true }

// Availability / calendar queries
{ dateKey: 1, active: 1, roomTypeId: 1 }
{ bookingId: 1, active: 1 }
{ type: 1, dateKey: 1, active: 1 }
{ villaBookingId: 1 }  // optional helper when type=booking and exclusive villa
```

## Supporting indexes (other collections)

| Collection | Index |
|------------|-------|
| `roomUnits` | `{ roomTypeId: 1, status: 1 }`, unique `{ roomNumber: 1 }` (property-wide) |
| `bookings` | keep existing; add `{ reference: 1 }` unique, `{ status: 1, checkInKey: 1 }` |
| `reservationItems` | `{ bookingId: 1 }`, `{ roomTypeId: 1 }` |
| `dailyRates` | unique `{ roomTypeId: 1, ratePlanId: 1, dateKey: 1 }` |

## Migration sequencing (conceptual — Phase 02)

1. **Backup** production.  
2. Create `roomUnits` (admin-approved mapping; default 1 draft unit per type **unpublished** until approved).  
3. Create `inventoryNights` + unique `(unitId, dateKey)`.  
4. **Dry-run backfill:** for each active legacy `roomBlocks` row, map `roomId` → sole mapped `unitId` (or fail report if ambiguous).  
5. Verify: count(active inventoryNights) == count(active roomBlocks) for mapped units; no duplicate unit-nights.  
6. Deploy **dual-write**: new writers write `inventoryNights` (+ temporarily `roomBlocks` for rollback window if needed).  
7. Switch **availability reads** to `inventoryNights` (`INVENTORY_V2=true`).  
8. Stop writing `roomBlocks`; keep collection.  
9. **Do not drop** legacy unique index until verified zero writers and owner sign-off (index drop is irreversible ops risk).  
10. Rollback limitation: after multi-unit bookings exist, turning off a flag **cannot** safely revert to `roomId+dateKey` uniqueness — use forward recovery (see migration doc).

## Parallel conflicting authorities — prevention

| Rule | Enforcement |
|------|-------------|
| Only one write path for occupancy | Feature flag + code review: all allocation via `inventory.allocateUnitNights()` |
| Availability must use same collection as allocate | `availability.search` and `inventory.allocate` share repository |
| No quantity-only sells | Sellable count derived from `roomUnits` in `in_service` status |

## Service contracts (summary)

### `allocateUnitNights(session, { unitIds, nightKeys, bookingId, type, status })`

- Insert one doc per `(unitId, nightKey)` with `active: true`  
- On duplicate key → abort transaction, throw `INVENTORY_CONFLICT`  
- Never insert partial set (transaction)

### `releaseByBookingId(session, bookingId)`

- Set `active: false` (or delete) all nights for booking  
- Preserve history fields / write `reservationEvents`

### `findAvailableUnits(roomTypeId, nightKeys, capacityRules)`

- Candidate units: `in_service`, matching type  
- Exclude units with any active night in `nightKeys`  
- Return units that are free for **entire** stay (continuous assignment)

## Contiguous stay rule

A guest room line must be assignable to **one physical unit for all nights** unless an explicit future split-stay feature is enabled (out of scope). Availability counting must not sum independent daily free counts and claim “2 rooms available for 5 nights” if no single unit is free all 5 nights.

## Acceptance criteria

- Two concurrent bookings for the same unit-night: one succeeds, one gets 409.  
- Two units of same type: both can be booked same night.  
- Entire villa: either all included units allocated or none.  
- Maintenance on one unit: villa booking fails if that unit is included; individual booking of other units still possible.

---

## Availability engine (authoritative service)

Canonical service used by public search, booking create, admin manual booking, modifications, calendars, blocks, villa, and external manual entry.

### Inputs

```
AvailabilityQuery {
  checkInKey, checkOutKey,           // UTC YYYY-MM-DD compatible
  adults, children, infants,
  roomCount?,                        // desired rooms
  mode: "rooms" | "entire_villa",
  roomTypeIds?,                      // filter
  ratePlanId?,
  currency?,
  ignoreBookingId?                   // for modifications
}
```

## Outputs

```
AvailabilityResult {
  nights, nightKeys,
  roomTypes: [{
    roomTypeId, name, slug, media,
    maxAssignableUnits,              // continuous free units for full stay
    unitsAvailableIds[],             // free for entire stay
    capacityOk,
    restrictionsOk, stopSell,
    quotes: [{ ratePlanId, nightlyBreakdown, totalMinor, currency }]
  }],
  villa?: { available, missingUnitIds[], quote }
}
```

## Pseudocode

```
nightKeys = enumerate [checkIn, checkOut)
validate length vs settings min/max stay
validate lead time / same-day / CTA CTD using restrictions + settings

if mode == entire_villa:
  units = included in-service units
  available = none of units has active inventory night in nightKeys
             (except nights belonging to ignoreBookingId)
  return villa availability + quote

for each published roomType:
  candidates = in_service units of type
  freeUnits = units with ZERO active nights overlapping nightKeys
              (excluding ignoreBookingId)
  # continuous stay: unit must be free all nights
  apply capacity filters
  apply stop-sell / rooms-to-sell caps
  compute quotes via pricing service
```

## Transactions

Search: read-only.  
Allocate: multi-document insert in session; conflict → 409.  
Modify: allocate new → release old in one transaction (see reservation spec).

## Acceptance

Same-day turnover allowed; multi-unit same type sellable; villa exclusive; pending holds counted; no day-count loophole for room changes mid-stay.
