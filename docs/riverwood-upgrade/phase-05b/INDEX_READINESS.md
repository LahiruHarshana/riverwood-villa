# Index readiness (Phase 05B)

## Read-only check (admin)

`GET /api/admin/inventory-indexes` returns:

- `ready` — boolean
- `missing` — index names
- `remediation` — pointer to this document

This route **does not** create indexes.

## Isolated development setup

1. Point `MONGODB_URI` at an isolated database (name must start with `riverwood_test_inventory_` for automated tests).
2. Run `npm run inventory:indexes:setup`.
3. Re-run the read-only check or `npm run test:integration -- index-readiness`.

## Production

Do not run setup against `riverwood-villa`, `production`, or `prod` unless `INVENTORY_INDEX_SETUP_CONFIRM=approved` is set after owner sign-off.

Physical room `POST /api/admin/room-units` returns HTTP **503** with `INDEX_MISSING` when `roomUnits.normalizedRoomNumber` unique index is absent.