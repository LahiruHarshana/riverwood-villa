# Phase 15B visual QA report

Screenshots are in `docs/riverwood-upgrade/phase-15b/screenshots/`. Captures used isolated APIs and synthetic data.

## Inspected results

- Tablet reservations at 1024px show cards with Status, Payment and Balance. Search placeholder `Search reservations` is fully visible.
- Mobile reservations show the same Payment, Balance and Status fields. Search is full width.
- Tablet timeline at 1024px uses stay cards. `Phase Fifteen Guest` and `Historical Guest` are fully readable.
- Mobile mapping cards show `Approved` without horizontal scrolling.
- Public mobile rooms menu covers the hero with an opaque overlay. The rooms heading is not visible above the menu.

## Browser checks

- Isolated `/rooms` at a mobile viewport opened and closed the menu. The overlay covered the hero.
- Isolated admin HTML routes responded 200 with the test session cookie. Interactive admin verification was completed in Playwright Chrome because the session cookie is HTTP-only.

## Remaining visual notes

Desktop reservation tables still show Payment and Balance from the `xl` breakpoint. That layout was not part of the open Phase 15 tablet defects.
