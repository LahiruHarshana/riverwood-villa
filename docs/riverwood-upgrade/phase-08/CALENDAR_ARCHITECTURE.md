# Calendar architecture

Phase 08 adds an operational Rates & Availability Calendar at `/admin/rates/calendar`.

## Authorities

- Nightly prices come from the Phase 07B pricing engine (`resolveNightWithExplanation`).
- Legacy live availability comes from `roomBlocks`.
- Configured physical capacity comes from `roomUnits`.
- V2 simulated availability comes from `inventoryNights` and is labelled as simulation while `INVENTORY_V2` is disabled.
- Entire-villa availability uses `villaConfigurations.includedUnitIds`. There is no independent villa capacity pool.

These inventory authorities are displayed separately and are never combined as independent sales.

## Data load

`GET /api/admin/rates/calendar` batch-loads rooms, rate plans, daily rates, seasons, weekend rules, restrictions, units, inventory nights, villa configuration and legacy blocks for a bounded date range. The server calculates every cell. The UI does not reimplement pricing.

## Persistence

Additive collections:

- `restrictions`
- `restrictionEvents`
- `calendarBatches`
- `calendarEvents`
- `calendarLock`

Indexes are created only on isolated `riverwood_test_*` databases.

## Safety

- `INVENTORY_V2` remains disabled.
- Public rate-plan sales remain disabled.
- Public booking continues to use legacy `pricePerNight` and `roomBlocks`.
- Historical booking snapshots are not rewritten.
