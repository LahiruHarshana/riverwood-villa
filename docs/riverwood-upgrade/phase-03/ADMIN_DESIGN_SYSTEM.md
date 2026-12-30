# Admin Design System (Phase 03)

Tokens live under `.admin-app` in `app/admin/admin.css` as `--ops-*` variables.

## Palette

| Token | Value | Usage |
|-------|-------|-------|
| `--ops-sidebar` | `#0B1F3A` | Navigation |
| `--ops-primary` | `#1D4ED8` | Primary actions |
| `--ops-bg` | `#F5F7FA` | Page background |
| `--ops-surface` | `#FFFFFF` | Cards, header |
| `--ops-text` | `#172B4D` | Primary text |
| `--ops-muted` | `#64748B` | Secondary text |
| `--ops-border` | `#E2E8F0` | Dividers |

Legacy `--ra-*` tokens remain for transitional components (forms, `RoomForm`).

## Layout

- Sidebar: 256px / 72px collapsed
- Header: 68px sticky
- Content padding: 16px mobile, 24–32px desktop
- Card radius: ~12px; controls: 8px

## Typography

- Page title: `admin-page-title` (~26–28px)
- Section title: 16–17px semibold
- Table/body: 13–14px

## Status

Reservation and publication badges: `components/admin/ui/AdminStatusBadge.tsx` + `lib/admin/status.ts`.