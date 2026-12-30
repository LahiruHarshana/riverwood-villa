# Phase 08 visual QA report

All 20 required screenshots were captured from the isolated calendar Playwright run and reviewed.

## Review notes

- Desktop calendar shows the Inventory V2 notice, sticky-capable grid, restriction rows and Rates & Availability navigation.
- `02-calendar-14-days.png` shows 14 date columns from 2026-08-10 through 2026-08-23.
- Rate source details, single-rate editor, saved override, date-range selection, bulk preview, bulk success and stale-preview conflict were captured after the corresponding UI state was asserted.
- Restriction screenshots show the date range, room type, minimum stay, stop sell, CTA and CTD controls. After save, the grid shows minimum stay 3, Stop sell, CTA and CTD on 2026-08-10 to 2026-08-12.
- Inventory breakdown separates legacy live availability, configured capacity and simulated remaining units.
- Entire-villa shared inventory is shown after included units are mapped in the isolated database.
- Unmapped villa inventory is shown as unverified.
- Change history lists bulk apply, override and saved override events.
- Mobile screenshots use a date-focused layout and an accessible rate editor dialog.
- Tablet screenshot uses a 1024×768 viewport with a scrollable grid.

## Capture notes

Full-page screenshots temporarily disable sticky positioning so Playwright does not duplicate the sidebar or top bar. The 14-day grid capture temporarily unclips overflow so all 14 columns are painted. These capture styles are test-only.

The Cursor browser session could open the public homepage and the admin login page. Isolated calendar authentication uses an HttpOnly test cookie that the browser tool cannot set, so authenticated calendar interaction was verified with the real Playwright calendar suite.

## Integrity

20 PNG files are present. All hashes are unique. Dimensions are recorded in `SCREENSHOT_INDEX.md`.
