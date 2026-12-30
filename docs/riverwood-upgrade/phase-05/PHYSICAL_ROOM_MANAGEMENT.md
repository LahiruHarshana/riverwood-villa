# Physical room management

Admin routes:

- `/admin/rooms/units` — operational list (desktop table, mobile cards)
- `/admin/rooms/units/new` — single unit form
- `/admin/rooms/units/bulk` — batch generation with server preview
- `/admin/rooms/units/[unitId]` — detail, archive, restore

Quantity on room types is derived from `roomUnits` (`in_service` counts returned on `/api/admin/rooms`).