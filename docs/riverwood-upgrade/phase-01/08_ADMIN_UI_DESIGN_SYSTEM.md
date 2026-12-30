# Phase 01 — Admin UI Design System

## Direction

Original **Riverwood Ops** hospitality extranet: information-dense, calm, professional.  
**Not** Booking.com branding/layout. **Not** marketing-site sage-paper aesthetic for ops chrome.

## Relationship to existing `admin.css`

Current tokens (`--ra-paper`, `--ra-sage`, soft green ops look) remain usable for transitional screens.  
**Target V2 tokens** (new CSS variables, e.g. `--ops-*`) for redesigned shell:

| Token | Value | Role |
|-------|-------|------|
| `--ops-nav-bg` | `#0B1F33` (midnight navy) | Sidebar |
| `--ops-nav-text` | `#E8EEF4` | Nav text |
| `--ops-nav-active` | `#1D4ED8` | Active item |
| `--ops-bg` | `#F4F6F8` | Page background |
| `--ops-surface` | `#FFFFFF` | Cards/tables |
| `--ops-border` | `#E2E8F0` | Hairlines |
| `--ops-text` | `#0F172A` | Body |
| `--ops-muted` | `#64748B` | Secondary |
| `--ops-primary` | `#2563EB` | Primary actions |
| `--ops-primary-hover` | `#1D4ED8` | |
| `--ops-success` | `#059669` | Confirmed |
| `--ops-warning` | `#D97706` | Pending |
| `--ops-danger` | `#DC2626` | Cancel / errors |
| `--ops-info` | `#0284C7` | |

**Retain/extend components:** `AdminShell`, `AdminPageHeader`, `AdminTopBar`, `FilterChips`, `StatsCard`, `BookingStatusBadge` (extend statuses), `ImageUploader`, `GuestWhatsAppComposer`, `Spinner`, SweetAlert2 confirmations → standardize to Modal.

**Replace gradually:** `Sidebar` nav model, `RoomForm` → wizard, `RoomCard` → denser type row, `BookingTable` → reservation table.

## Layout

| Spec | Value |
|------|-------|
| Sidebar width | 248px desktop; collapsible to 72px icon rail |
| Header height | 56px |
| Content max | fluid with 24px padding |
| Table row height | 44–48px compact |
| Drawer width | 420–480px |

## Typography

- UI sans: keep system stack for density **or** existing admin font — avoid marketing display fonts in ops  
- Scale: 12 / 13 / 14 / 16 / 20 / 24  
- Table: 13px; labels: 12px uppercase tracking optional sparingly  

## Spacing scale

4 / 8 / 12 / 16 / 24 / 32 / 48

## Components

| Component | Spec |
|-----------|------|
| Buttons | Primary blue solid; secondary outline; danger text/outline; 36px height |
| Inputs | 36px, 1px border, focus ring blue 2px |
| Badges | Pill status: pending amber, confirmed green, cancelled gray/red, checked-in blue |
| Cards | White, 1px border, shadow elev-1 only |
| Tables | Sticky header, zebra optional subtle, row hover |
| Drawers | Right slide for booking detail / calendar |
| Modals | Centered confirm destructive |
| Toasts | Top-right, 4s, success/error |
| Date pickers | Prefer existing `react-day-picker` for ranges in admin calendars |
| Empty states | Icon + one sentence + primary CTA |
| Skeletons | Table and calendar placeholders |

## Responsive

- **Desktop:** full sidebar + calendars  
- **Tablet:** collapsible sidebar; calendar horizontal scroll; drawers full-height  
- **Mobile:** bottom nav or hamburger; calendars switch to agenda/list; wizard single-column steps  

## Accessibility

WCAG AA contrast on navy/white; focus visible; keyboard for tables and wizard; drag-drop always has button alternatives.

## Screen specs (wireframe-level)

### Dashboard `/admin`

Top KPIs: occupancy tonight, arrivals, departures, pending, unpaid.  
Panels: pending queue, today’s arrivals/departures, recent activity. Avoid decorative hero.

### Reservations list

Toolbar filters + search; dense table; row click → detail.

### Reservation detail

Two-column: summary + guest | items + payments; timeline; action bar.

### Room types list

Table/cards hybrid; status chips; completion bar.

### Wizard

Left step rail + main form + sticky footer (Back / Save draft / Continue).

### Availability calendar

Excel-like grid: sticky room column + date header; cell edit popover; bulk bar.

### Reservation calendar

Gantt: unit rows, booking bars, drawer on click.

### Settings

Tabbed sections; save bar; dirty state.