# Phase 05 admin APIs

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/admin/room-units` | List units + summary counts |
| POST | `/api/admin/room-units` | Create unit |
| GET/PATCH | `/api/admin/room-units/[id]` | Read/update unit |
| POST | `/api/admin/room-units/bulk` | Bulk create (`preview: true` for dry-run) |
| POST | `/api/admin/room-units/[id]/archive` | Archive |
| POST | `/api/admin/room-units/[id]/restore` | Restore |
| GET/PATCH | `/api/admin/villa-configuration` | Entire villa config |
| GET/PATCH | `/api/admin/inventory-mapping` | Mapping rows |
| POST | `/api/admin/inventory-mapping/validate` | Dry-run validation |
| GET | `/api/admin/inventory-readiness` | Readiness indicators |

All routes use `requireAdminOrResponse` and Zod validation at the service boundary.