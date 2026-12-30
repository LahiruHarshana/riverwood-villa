# Phase 01 — Interactive Reservation Calendar

**Route:** `/admin/calendar`

## Layout

- Rows: physical units grouped by room type (+ villa band optional)  
- Columns: dates  
- Bars: reservations spanning nights (check-in inclusive, check-out exclusive end)  
- Overlay marks: maintenance, owner, pending  
- Today column highlight  
- Views: 7 / 14 / 30 days  

## Bar content

Guest name, reference, status color, source icon.

## Interactions

| Action | UX | Server |
|--------|-----|--------|
| Click bar | Open details drawer | GET reservation |
| Click empty range | Create reservation / block menu | |
| Move assignment | Button “Change room” + unit picker (drag optional) | validate + reallocate |
| Extend stay | Drawer date edit | modification transaction |
| Block dates | Modal type maintenance/owner | insert inventoryNights |

**Accessibility:** All drag operations have keyboard/button equivalents. Failed moves toast error; original allocation unchanged.

## Filters

Room type, status, source, search guest/reference.

## Entire villa visualization

Villa bookings render as a grouped bar across all included units or a dedicated villa swimlane linked to unit locks — prefer **locks on each unit row** so conflicts are visible.