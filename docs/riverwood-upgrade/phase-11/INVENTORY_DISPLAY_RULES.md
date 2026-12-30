# Phase 11 inventory display rules

The reservation timeline reads one inventory authority at a time. It never adds `roomBlocks` counts and `inventoryNights` counts together.

## Authority

| Mode | Live stay source | Live block source | Extra display rows |
| --- | --- | --- | --- |
| Inventory V2 disabled | Bookings on legacy room-type rows | `roomBlocks` without a matching holding booking | Simulated unit and villa rows from recorded V2 documents |
| Inventory V2 enabled | `inventoryNights` on physical unit rows | `inventoryNights` maintenance and owner allocations | Villa band for entire-villa stays |

While Inventory V2 is disabled, legacy reservations appear on room-type rows labeled `Physical unit not assigned`. The timeline does not invent a confirmed physical unit assignment for those stays.

## Labels

- Legacy room type: `{Room} · Legacy room type · Physical unit not assigned`
- Unmapped room type: `{Room} · Unmapped · No physical units recorded`
- Simulated unit: `{Number} · {Room} · Simulated V2 unit`
- Simulated villa occupancy: `Simulated V2 villa occupancy`
- Live V2 assignment uses recorded unit identifiers when they exist

Missing unit mappings and historical legacy bookings stay on labeled room-type or unmapped rows. The timeline does not invent assignments.

## Entire villa

When Inventory V2 is enabled, an entire-villa reservation occupies every included unit row and also appears on the villa band.

When Inventory V2 is disabled, an entire-villa reservation appears on the simulated villa band. Included simulated unit rows may also show that stay when matching `inventoryNights` exist. Those unit rows remain labeled as simulated and are not live availability.

## Checkout and timezone

Stays occupy checkout-exclusive nights. A stay from 2026-11-10 to 2026-11-13 occupies 10, 11 and 12 November. Operational weekday labels use Asia/Colombo.

## Simulation

If Inventory V2 is disabled and unit or night documents exist, the payload sets `simulation: true` and the notice states that unit rows are simulated V2 data and are not live availability.
