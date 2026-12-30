# Room Wizard Implementation

## Routes

- Create: `/admin/rooms/new` → `RoomWizard` (`mode="create"`).
- Edit: `/admin/rooms/[id]/edit` → loads `GET /api/admin/room-wizard/[id]` with `getRoomById` fallback.

## UI

- Component: `components/admin/room-wizard/RoomWizard.tsx`
- Layout tokens: `room-wizard-shell`, `room-wizard-grid`, sticky step nav + summary + footer.
- Steps 1–8 per Phase 01 spec (details, beds, bathrooms, amenities, photos, physical rooms, pricing, review).
- React Hook Form + `roomWizardSchema` / per-step validators.

## APIs

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/admin/room-wizard` | Create new draft room |
| GET | `/api/admin/room-wizard/[roomId]` | Load merged wizard state |
| PATCH | `/api/admin/room-wizard/[roomId]` | Save draft (version check) |
| POST | `/api/admin/room-wizard/[roomId]` | `action: "publish"` |

## Supporting modules

- `lib/validation/room-wizard.ts` — Zod schemas, slug helper.
- `lib/services/room-wizard-persistence.ts` — MongoDB read/write.
- `lib/admin/room-wizard-client.ts` — browser client.
- `lib/admin/amenities-catalog.ts` — categorized amenity list.

## Compatibility

- Legacy `images[]` kept in sync with `media[]` cover ordering.
- Room list continues to use existing `/api/admin/rooms` with added lifecycle fields.
- `INVENTORY_V2` remains off; publish rejects multiple physical rooms until enabled.