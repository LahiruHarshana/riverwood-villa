# Reusable Admin Components

## New (Phase 03)

| Component | Path |
|-----------|------|
| AdminShellProvider | `components/admin/shell/AdminShellContext.tsx` |
| AdminSidebar | `components/admin/AdminSidebar.tsx` |
| AdminTopBar | `components/admin/AdminTopBar.tsx` (rewritten) |
| AdminButton | `components/admin/ui/AdminButton.tsx` |
| AdminCard | `components/admin/ui/AdminCard.tsx` |
| AdminMetricCard | `components/admin/ui/AdminMetricCard.tsx` |
| AdminStatusBadge | `components/admin/ui/AdminStatusBadge.tsx` |
| AdminSearchInput | `components/admin/ui/AdminSearchInput.tsx` |
| AdminEmptyState | `components/admin/ui/AdminEmptyState.tsx` |
| AdminErrorState | `components/admin/ui/AdminErrorState.tsx` |
| AdminLoadingSkeleton | `components/admin/ui/AdminLoadingSkeleton.tsx` |
| ReservationsListPage | `components/admin/ReservationsListPage.tsx` |
| RoomTypesTable | `components/admin/RoomTypesTable.tsx` |

## Retained / wrapped

- `AdminPageHeader`, `FilterChips`, `BookingTable`, `RoomForm`, `ImageUploader`, `GuestWhatsAppComposer`, `StatsCard` (legacy dashboard removed from use)
- `BookingStatusBadge` → thin wrapper over `AdminStatusBadge`
- `Sidebar.tsx` superseded by `AdminSidebar` (file retained, unused)