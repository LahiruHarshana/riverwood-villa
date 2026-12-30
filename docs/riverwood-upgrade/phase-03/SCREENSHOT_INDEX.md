# Screenshot Index

Location: `docs/riverwood-upgrade/phase-03/screenshots/`

**Verification method key:** `MOCKED` = Playwright `__session` cookie + routed `/api/admin/**` fixtures; `PUBLIC` = unauthenticated local dev render.

| File | Status | Method | Notes |
|------|--------|--------|-------|
| `01-login-desktop.png` | Captured | PUBLIC | `/admin/login` @ 1440×900 |
| `02-dashboard-desktop.png` | Captured | MOCKED | Synthetic dashboard summary |
| `03-dashboard-mobile.png` | Captured | MOCKED | 393×852 |
| `04-sidebar-expanded.png` | Captured | MOCKED | Desktop expanded |
| `05-sidebar-collapsed.png` | Captured | MOCKED | After collapse control |
| `06-rooms-desktop.png` | Captured | MOCKED | Synthetic room types |
| `07-rooms-mobile.png` | Captured | MOCKED | 393×852 |
| `08-room-create.png` | Captured | MOCKED | `/admin/rooms/new` |
| `09-room-edit.png` | Captured | MOCKED | `fixture-room-deluxe` |
| `10-reservations-desktop.png` | Captured | MOCKED | Synthetic bookings list |
| `11-reservations-mobile.png` | Captured | MOCKED | 393×852 |
| `12-reservation-details.png` | Captured | MOCKED | Pending booking detail |
| `13-reservation-details-mobile.png` | Captured | MOCKED | 393×852 |
| `14-mobile-sidebar.png` | Captured | MOCKED | Drawer open |
| `15-dashboard-tablet.png` | Captured | MOCKED | 768×1024 |
| `16-room-empty-state.png` | Captured | MOCKED | Empty rooms API override |
| `17-reservation-empty-state.png` | Captured | MOCKED | Empty bookings API override |
| `18-reservation-confirm-dialog.png` | Captured | MOCKED | SweetAlert2 cancel confirmation |
| `19-public-homepage.png` | Captured | PUBLIC | `/` smoke |
| `20-public-rooms.png` | Captured | PUBLIC | `/rooms` smoke |

Synthetic guest names and references only; no production data.