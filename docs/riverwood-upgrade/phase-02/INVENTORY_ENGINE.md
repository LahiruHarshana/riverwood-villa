# Phase 02 — Inventory Engine

## Authority split

| Mode | Reads/Writes |
|------|----------------|
| LEGACY (default) | Existing `roomBlocks` via current public APIs |
| V2 | `inventoryNights` via `lib/services/inventory-allocation.ts` |

Never mix authorities for a single booking flow.

## Contiguous stay

A unit must be free for **all** `nightKeys` in `[checkIn, checkOut)`. Daily free counts are not used to claim continuous availability.

## Allocation API (selected)

- `allocateMultipleRooms` — atomic multi-unit  
- `allocateEntireVilla` — all included units or fail  
- `modifyReservationAllocation` — KEEP / ACQUIRE / RELEASE  
- `createUnitBlocks` / `releaseBlock` — maintenance / owner  
- `confirmPendingHold` / `expirePendingHolds`  
- `searchAvailability` — advisory; allocate is authoritative  

Transactions required; fail closed if unavailable.

## Entire villa

Uses same `inventoryNights`. Config in `villaConfigurations`; default **disabled** until mapping approved. Unavailable included unit ⇒ villa unavailable.

## Modification example

Existing: 23–25 → Requested: 24–26 ⇒ KEEP 24–25, ACQUIRE 26, RELEASE 23. Conflict on ACQUIRE aborts with original intact.