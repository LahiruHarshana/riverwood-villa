# Phase 01 — Rates & Availability Calendar

**Route:** `/admin/availability`

## Grid model

- **Rows:** Room types (expandable to rate plans)  
- **Columns:** Dates (sticky header)  
- **Sticky first column:** room type name  

### Cell metrics

| Metric | Definition |
|--------|------------|
| Physical capacity | Count `in_service` units for type |
| Rooms sold | Distinct units with active booking nights that date |
| Pending holds | Units held by pending |
| Maintenance / owner | Units blocked non-booking |
| Rooms available | Capacity − sold − holds − maintenance − owner (and respecting stop-sell / rooms-to-sell cap) |
| Rooms to sell | Optional admin cap ≤ available |
| Open/Closed | Derived from stop-sell / closed flags |
| Daily price | From pricing engine for selected rate plan |
| Min/Max stay, CTA, CTD | From `restrictions` |

**Rule:** Cannot set rooms-to-sell above physical available. Cannot sell more than physical inventory.

## Interactions

- Click cell → popover edit price / restrictions  
- Shift-select / range select → bulk edit bar  
- Bulk: set price, min stay, stop sell, weekdays filter, preview diff → confirm → audit  
- Nav: prev/next period, Today, 7/14/30 day spans  
- Horizontal scroll; responsive → stacked type cards on mobile  

## Data sources

`roomUnits` + `inventoryNights` + `dailyRates` + `restrictions` + `ratePlans`

## Conflict handling

If bulk price overlaps seasonal lock or concurrent edit → show conflict list; apply none or partial with confirmation.