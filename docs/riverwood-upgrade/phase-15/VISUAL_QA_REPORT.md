# Phase 15 visual QA report

Screenshots are listed in `VISUAL_QA_INDEX.md`. Every Phase 15 image used a real isolated API. Mocked responses were not used for these captures.

## What rendered correctly

- Public homepage and rooms pages keep the marketing layout
- Legacy and gated request confirmations show room, dates, guests and pay-at-hotel
- Gated quotes show nightly breakdown, tax not recorded, and pending confirmation copy
- Admin login, dashboard, physical rooms, mapping, villa, calendars, reservation detail, payment ledger and notification retry show the expected synthetic data
- Config C calendar states that Inventory V2 is enabled and that legacy blocks are not combined as sales
- Config B calendar states that legacy live availability uses roomBlocks

## Remaining visual notes

- Tablet reservation tables clip Payment and Balance; horizontal scrolling is required
- Tablet timeline truncates guest names
- Mobile mapping table clips Status
- Mobile reservation search placeholder is clipped
- Public mobile menu overlay leaves the rooms hero heading visible
- Full-page public captures from the first pass were discarded because Lenis/GSAP distorted them; viewport recaptures replaced them

## Accessibility and responsive checks

- Login fields have labels
- Playwright Tab on desktop config B reached an input, button or link
- Unauthenticated admin routes redirect to login
- Mobile admin uses stacked reservation cards
- Public mobile rooms page exposes a menu button
- Dialog confirmation is required before payment recording and notification retry

## Duplicate captures

Identical hashes are expected for marketing pages that ignore the public booking flag, and for admin login or empty rate-plan surfaces that look the same in configs B and C.
