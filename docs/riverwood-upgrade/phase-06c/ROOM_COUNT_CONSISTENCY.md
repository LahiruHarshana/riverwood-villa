# Room count consistency

Configured inventory is derived from physical room records. There is no independently editable quantity field.

`summarizePhysicalUnits()` counts:

- **Configured** = non-archived units
- **In service**
- **Out of service**
- **Archived**

## Isolated dataset

Deluxe Double Room:

- A01 — In service
- A02 — Out of service
- A03 — Archived

Expected and observed:

- Total configured non-archived units: 2
- In-service units: 1
- Out-of-service units: 1
- Archived units: 1

## Surfaces

| Surface | Observed |
| --- | --- |
| Room types list | `1 in service`, `2 configured` |
| Physical rooms list | Configured 2, in service 1, out of service 1, archived 1 |
| Inventory readiness | `2 configured non-archived · 1 in service · 1 out of service · 1 archived` |
| Entire villa summary | Total configured physical rooms 2 |
| Inventory mapping | Units column 2 for Deluxe Double Room |

The earlier mismatch between Room Types reporting zero units and Physical Rooms showing units came from inconsistent fixture/setup state, not from a second stored quantity. Phase 06C uses one isolated dataset for these screens.

Configured inventory is distinct from legacy live sellable availability. Physical Rooms states that Inventory V2 is disabled and configured rooms are not the same as legacy live availability.
