# Phase 11 visual QA report

All 7 required screenshots were captured from the isolated reservation-calendar Playwright run and reviewed.

## Review notes

- `01-desktop-timeline.png` shows the separate Reservation Calendar, Inventory V2 disabled notice, legend, multi-week columns, pending/confirmed/checked-in bars, simulated maintenance and owner blocks, unmapped Family Room, and the simulated villa band. Legacy Deluxe rows are labeled `Physical unit not assigned`. Reservation Calendar is the active sidebar item.
- `02-confirmed-filter.png` shows Status set to Confirmed. Pending and checked-in bars are gone. Conflict Guest and Confirmed Guest remain on the legacy Deluxe row.
- `03-block-and-villa.png` starts on 2026-11-12. Maintenance appears on simulated unit D1, Owner block on D2, and Villa Guest appears on D1, D2 and the villa band. The villa bars are clipped at the right edge of the 1280px capture and remain available by horizontal scroll.
- `04-unmapped.png` filters Family Room. The empty stay state is shown, and both the legacy Family Room row and `Family Room · Unmapped · No physical units recorded` remain labeled.
- `05-conflict.png` shows the Pending Guest drawer, requested dates 2026-11-14 to 2026-11-16, `Requested dates conflict with existing legacy inventory.`, and a disabled Confirm date change button. Assignment remains `Physical unit not assigned`.
- `06-tablet-timeline.png` shows the week grid at 1024×900 with pending, conflict, maintenance, owner and unmapped rows. The sidebar remains visible.
- `07-mobile-timeline.png` shows stacked stay cards. Pending Guest, Conflict Guest, Confirmed Guest, In House Guest, Maintenance, Owner block, Villa Guest and the unmapped Family Room label are all visible.

## Capture notes

Full-page screenshots temporarily disable sticky positioning so Playwright does not duplicate the sidebar or top bar. On small screens the capture helper also hides the off-canvas sidebar so it does not enter document flow. These capture styles are test-only.

The isolated reservation-calendar suite authenticates with an HttpOnly test cookie. Authenticated timeline interaction was verified with that real Playwright suite.

## Integrity

7 PNG files are present. All hashes are unique. Dimensions are recorded in `SCREENSHOT_INDEX.md`.
