# API reference (Phase 06 additions)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/room-amenities` | List catalog amenities |
| POST | `/api/admin/room-amenities` | Create amenity |
| PATCH | `/api/admin/room-amenities/[id]` | Update amenity |
| POST | `/api/admin/room-amenities/[id]` | Archive (`action: archive`) or restore |
| GET | `/api/admin/inventory-indexes` | Read-only V2 index readiness |

Existing wizard routes unchanged: `/api/admin/room-wizard`, `/api/admin/room-wizard/[roomId]`.