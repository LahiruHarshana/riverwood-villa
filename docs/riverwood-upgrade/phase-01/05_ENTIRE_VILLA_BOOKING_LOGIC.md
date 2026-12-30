# Phase 01 — Entire Villa Booking Logic

## Model

`villaConfigurations` defines an exclusive sellable product that references a set of **physical units** (`includedUnitIds`). Booking the villa means allocating **every included unit** for every night of the stay in **one MongoDB transaction**.

There is **no** separate villa inventory pool. Villa and individual room bookings compete for the same `inventoryNights` rows keyed by `(unitId, dateKey)`.

## Allocation algorithm (atomic)

```
function allocateEntireVilla(session, { villaConfigId, nightKeys, bookingId }):
  config = load villaConfigurations by id
  assert config.enabled && published
  units = resolveIncludedUnits(config)  // exclude excludedUnitIds; only in_service
  if units empty → fail VILLA_MISCONFIGURED

  for each unit in units:
    for each night in nightKeys:
      insert inventoryNights { unitId, dateKey: night, type: booking, bookingId, active: true }
      // unique index conflict → abort entire transaction

  create booking { bookingMode: entire_villa, villaConfigurationId }
  create reservationItems (optional: one item per unit OR one villa line + unit assignments)
  commit
```

**Failure:** Any unavailable unit-night → **no** booking document, **no** partial inventory.

## Scenario matrix

| # | Situation | Expected behavior |
|---|-----------|-------------------|
| 1 | All physical rooms available | Villa bookable; individual rooms also bookable until villa takes them |
| 2 | One individual room reserved | That unit’s nights blocked; villa booking **fails** for overlapping nights if unit is included |
| 3 | Multiple individual rooms reserved | Villa fails if any included unit is blocked |
| 4 | Entire villa reserved | All included units blocked; no individual booking of those units |
| 5 | Room under maintenance | Unit nights type=`maintenance`; villa fails if included; other units sellable |
| 6 | Owner block | Same as maintenance with type=`owner` |
| 7 | Pending reservation holds inventory | Pending villa/room holds consume unit-nights (`active: true`) per settings |
| 8 | Pending expires | Job/process sets booking `expired`, releases nights, writes event — **not** TTL-only delete |
| 9 | Villa cancelled | Release all nights for bookingId; individuals become sellable |
| 10 | Individual cancelled | Release that booking’s unit nights only |
| 11 | Villa dates modified | Transaction: release old nights → allocate new nights; on conflict restore old (compensating) |
| 12 | Admin adds physical room while future villa bookings exist | New unit **not** auto-included; admin must update villa config. Existing villa bookings keep original assignment snapshot. Option: “include in future villa only” |
| 13 | Disable/archive physical room | Block new allocations; if future bookings assign that unit → require reassignment or block archive |
| 14 | Concurrent individual + villa | Both call allocate; unique `(unitId,dateKey)` ensures one wins; loser 409 |

## Maintenance / excluded rooms (default)

| Policy | Default (configurable later) |
|--------|------------------------------|
| Excluded service rooms | Listed in `excludedUnitIds`; never required for villa |
| Maintenance during villa request | Villa unavailable if any **included** unit has maintenance on stay nights |
| Owner blocks | Same as maintenance for availability |
| Admin override | Manual booking may exclude a unit only by changing villa config first |

## Public / admin product

- Public: “Entire villa” option when `bookingSettings.entireVillaEnabled` and config published.  
- Quote uses villa pricing path (rate plans applicable to villa).  
- Confirmation follows same settings (manual/auto).

## Consistency checks

- Villa stay nights ⊆ free nights for **every** included unit.  
- Cannot confirm villa if inventory already released incorrectly.  
- Modification uses same engine as create.