# Phase 15B defect register

| ID | Severity | Finding | Fix | Status |
| --- | --- | --- | --- | --- |
| P15-10 | Low | Tablet reservation table clipped Payment and Balance | Tablet and mobile now use reservation cards that show Status, Payment and Balance | Fixed |
| P15-11 | Low | Tablet timeline clipped guest names | Timeline cards are used through 1100px, so 1024px tablet shows full guest names | Fixed |
| P15-12 | Low | Mobile mapping table clipped Status | Mobile mapping cards show Approved status and Review mapping | Fixed |
| P15-13 | Low | Reservation search placeholder was clipped | Search is full width on small screens; placeholder is `Search reservations` with the longer accessible name | Fixed |
| P15-14 | Low | Public mobile menu left the rooms hero visible | Overlay is portaled to `document.body` with an opaque background above the hero | Fixed |
| P15-16 | Medium | Sitemap timeout returned static URLs only and silently dropped room URLs | Lookup failure now throws and is logged; empty catalogues still emit static URLs | Fixed |
| P15-17 | Medium | Isolated build and pricing preview remained sensitive to timing; piped `tee` could hide failures | Sitemap lookup no longer creates indexes; preview waits were tightened; `scripts/run-logged.mjs` preserves command exit status | Fixed |

No production data was used.
