# Room Draft and Publish Flow

## New room type

1. Administrator opens wizard; step 1 requires name + slug for draft saves.
2. `POST /api/admin/room-wizard` inserts `rooms` document with `lifecycleStatus: draft`, `isAvailable: false`.
3. Incomplete data allowed on draft; `wizardStep` persisted on document.

## Editing published room

1. Published row in `rooms` unchanged on disk.
2. Edits saved to `roomDrafts` (`roomTypeId`, `payload`, `version`, `wizardStep`).
3. `GET /api/admin/room-wizard/[id]` merges published room + draft payload for the UI.

## Publish

1. Client POST with full payload; server validates `publishRoomWizardSchema`.
2. On success: updates `rooms` with published fields, sets `lifecycleStatus: published`, clears matching `roomDrafts`.
3. Concurrent edits: `expectedVersion` → `STALE_VERSION` (409).

## Guards

- Duplicate slug → `CONFIGURATION_CONFLICT` (409).
- Multiple physical rooms without V2 → `FEATURE_DISABLED` (503).
- Draft rooms are never publicly visible (`isRoomPubliclyVisible`).

## Collections

- `rooms` — authoritative published (or standalone draft) room types.
- `roomDrafts` — unpublished edit snapshots for published IDs only.