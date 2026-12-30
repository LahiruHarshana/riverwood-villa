# Phase 07A completion report

Phase 07A delivered professional rate-plan management and server-calculated pricing preview. Public booking still uses legacy `pricePerNight`. Phase 07B was not started. Nothing was deployed.

## 1. Rate plan domain architecture

Admin-only commercial offers live in `lib/domain/rate-plans`, `lib/services/rate-plans.ts` and `lib/services/pricing-preview.ts`. Lifecycle is draft, active configuration, inactive and archived. `publicBookingEnabled` remains false.

## 2. MongoDB collections and indexes

Additive collections: `ratePlans`, `ratePlanEvents`, `ratePlanGraphLock`. Unique normalized codes and supporting indexes are created only on isolated `riverwood_test_*` databases.

## 3. Pricing modes

Room base, independent room-specific amounts, derived percentage and derived fixed amount. Direction is explicit. Invalid, negative or zero nightly results are rejected.

## 4. Dependency resolution

Derived plans form a DAG with max depth 3. Cycles, missing or archived parents, incompatible assignments and currency mismatches are rejected. Graph writes use a transaction and `ratePlanGraphLock`.

## 5. Currency and rounding

USD and LKR. New calculations use integer minor units and basis points. Nightly percentage adjustments round half-up. Cross-currency preview requires approved booking-settings FX.

## 6. Meal configuration

Meal arrangements are explicit. Derived meal adjustments are not charged twice. Templates do not invent property meal services.

## 7. Cancellation configuration

Free, non-refundable, partial and custom policies with structured windows and no-show rules. Preview does not execute charges or refunds.

## 8. Payment policies

Pay at Property and Bank Transfer. Deposit rules are validated in preview. Online capture is not implemented. Historical 30% wording is not applied automatically.

## 9. Booking restrictions

Min/max nights, advance windows, arrival/departure weekdays, sale windows and stay windows use checkout-exclusive date-only semantics.

## 10. Pricing preview

`/admin/rates/preview` calculates eligible and ineligible plans on the server. The notice states that no inventory is held and no booking is created.

## 11. Real database persistence verification

`npm run test:e2e:rates` created, reloaded, activated and previewed plans through the browser, Next.js routes and isolated MongoDB.

## 12. Expected versus actual price calculations

See `TEST_RESULTS.md`. Fixture totals matched: 300.00, 255.00, 345.00, 310.50, 525.00, and after base 120: 120.00 / 102.00 / 135.00 / 121.50 nightly.

## 13. Created and modified files

Created domain, validation, services, admin APIs, admin pages, UI, tests, isolated server scripts and `docs/riverwood-upgrade/phase-07a/`. Modified navigation, collections, money formatting, admin CSS, package scripts and Playwright ignore lists.

## 14. Test results

See `TEST_RESULTS.md`.

## 15. Visual review

See `VISUAL_QA_REPORT.md` and `SCREENSHOT_INDEX.md`.

## 16. Remaining limitations

- Public rate plans are not activated.
- Daily, seasonal and occupancy pricing are not implemented.
- Browser authentication used an isolated test cookie.
- Owner prices, taxes, meals and cancellation terms remain unconfigured.

## 17. Owner configuration requirements

See `REMAINING_OWNER_DECISIONS.md`.

## 18. Phase 07B readiness

Phase 07B may add daily and seasonal pricing. It was not started. Production deployment and Inventory V2 activation are not approved.
