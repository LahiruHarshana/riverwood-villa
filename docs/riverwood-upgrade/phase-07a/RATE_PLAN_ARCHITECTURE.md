# Rate plan architecture

Phase 07A adds an admin-only commercial rate-plan system. Public booking continues to use legacy `pricePerNight` on `app/api/bookings`.

## Layers

- Domain: `lib/domain/rate-plans/*`
- Persistence: `lib/services/rate-plans.ts`
- Preview: `lib/services/pricing-preview.ts`
- Admin APIs: `app/api/admin/rate-plans/*`, `app/api/admin/pricing/preview`
- Admin UI: `/admin/rates/plans`, `/admin/rates/preview`

## Lifecycle

`draft` → `active` (configuration only) → `inactive` → `archived` → restore to `draft`.

`publicBookingEnabled` is always `false` in this phase. Activating a configuration does not publish rates to the website.

## Pricing modes

- `room_base`: published room `pricePerNight` / optional `basePriceMinor`
- `independent`: room-specific nightly amounts
- `derived_percent`: parent ± basis points
- `derived_fixed`: parent ± minor units

Derived prices are calculated at preview time and are not stored as authoritative room prices.

## Safety

- Inventory V2 remains disabled.
- Preview never writes bookings, roomBlocks, inventoryNights, payments or reservationItems.
- Historical booking documents are not rewritten when rates change.
