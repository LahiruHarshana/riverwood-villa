# Phase 07B architecture

Phase 07B adds a dynamic pricing engine on top of Phase 07A rate plans. Public booking still uses legacy `pricePerNight`. Inventory V2 and public rate-plan sales remain disabled.

## Layers

1. Domain rules in `lib/domain/dynamic-pricing`
2. Persistence in `lib/services/dynamic-pricing.ts`
3. Nightly resolution in `lib/domain/dynamic-pricing/resolve.ts`
4. Preview orchestration in `lib/services/pricing-preview.ts`
5. Admin APIs under `/api/admin/seasonal-rates`, `/daily-overrides`, `/weekend-pricing`, `/occupancy-pricing` and `/pricing/preview`
6. Admin screens under `/admin/rates/seasons`, `/weekend`, `/overrides`, `/occupancy` and `/preview`

## Collections

Additive collections: `seasonalRates`, `seasonalRateEvents`, `dailyRates`, `dailyRateEvents`, `weekendPricing`, `weekendPricingEvents`, `occupancyRules`, `occupancyRuleEvents`, `dynamicPricingLock`.

Indexes are created only on isolated `riverwood_test_*` databases.

## Safety

- Preview never writes bookings, blocks, inventory nights, payments or reservation items.
- Historical bookings are not rewritten when rates change.
- Internal notes stay on admin serializers and are not exposed on public booking APIs.
