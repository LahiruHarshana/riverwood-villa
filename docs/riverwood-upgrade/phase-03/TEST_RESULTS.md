# Phase 03 Test Results

Executed on 2026-12-22 (local).

| Command | Result |
|---------|--------|
| `npm run typecheck` | **PASSED** |
| `npm run test:unit` | **PASSED** (21 tests, incl. `dashboard-summary.test.ts`) |
| `npm run test:integration` | **PASSED** (9 tests) with non-sandbox permissions |
| `npm run lint` (scoped) | **PASSED** |
| `npm run lint:all` | **FAILED** — 22 problems (13 errors, 9 warnings), mostly pre-existing: `BookingSearch.tsx`, `SiteHeader.tsx`, `RoomForm.tsx`, `lib/auth.ts`, etc. New admin hook lint for `useRooms` / `useBookings` resolved. |
| `npm run build` | **PASSED** |
| `npm run test:e2e` | **BLOCKED** — `Error: No tests found` |

## Dashboard unit tests

- Confirmed-only arrivals/departures on property date
- Pending excluded from arrivals tab
- UTC date key alignment