# Responsive Verification (Phase 03B)

## Automated (Playwright)

- **Desktop Chrome** project: admin login, dashboard metrics, navigation, rooms list/search, reservations filters, responsive overflow checks, public smoke (`tests/e2e/admin-responsive.spec.ts`, `public-regression.spec.ts`).
- **Mobile Chrome** project (Pixel 5): same suite where not viewport-gated; dedicated mobile captures in `admin-visual-capture.spec.ts` (393×852, drawer, reservation cards).
- **Visual captures:** tablet 768×1024, desktop 1440×900, collapsed sidebar.

## Method

Authenticated admin layout tests use **mocked** `/api/admin/**` responses and a fixture `__session` cookie. This validates CSS, structure, and client behaviour without Firebase administrator credentials.

## Viewports exercised

| Size | Coverage |
|------|----------|
| 1920×1080 / 1440×900 | Desktop captures + desktop project default |
| 1280×800 | Playwright Desktop Chrome device profile |
| 1024×768 | Sidebar + table scroll via responsive spec |
| 768×1024 | `15-dashboard-tablet.png` |
| 393×852 / 375×812 | Mobile captures + Pixel 5 project |

## Checklist status

- Body horizontal overflow: checked in `admin-responsive.spec.ts` (no unexpected `documentElement.scrollWidth` growth).
- Mobile drawer: open/close via menu control; capture `14-mobile-sidebar.png`.
- Tables: horizontal scroll on desktop lists; mobile reservation presentation via list/cards.
- Confirm dialogs: SweetAlert2 visible above content (`18-reservation-confirm-dialog.png`).

## Not verified

- Real Firebase administrator session at all breakpoints.
- Pixel-perfect public marketing baselines (smoke-only).

## Manual follow-up (optional)

- Physical device touch testing for long-press and iOS Safari safe areas.
- Real confirm-reservation flow with live PATCH + notifications (disabled in mocks).