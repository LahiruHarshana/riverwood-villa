# Phase 12 completion report

Phase 12 delivered an admin booking-settings screen for saved policies. Phase 13 was not started. Nothing was deployed or pushed.

## Implementation

- `/admin/settings/booking` with confirmation, holds, stay times, occupancy, stay length, room and villa options, payment methods, currency and FX, taxes, deposits, cancellation, no-show and notification sections
- Policy status table that distinguishes a saved configuration from an active public-booking rule
- Server Zod validation for times, age bands, percentages, FX rates and contradictory rules
- Optimistic version checks, explicit save confirmation, actor/timestamp history and redacted bank account numbers
- Admin-only effective-policy preview that creates no booking, allocation, payment or notification
- Consumers continue to read `getBookingSettings`
- Public booking still uses the legacy pending path, 1–30 night stay limits and current notification behavior
- Automatic confirmation can be saved, but it is not activated for public or admin creates in this phase

Inventory V2, public rate-plan sales and production cutover remain disabled. Historical booking totals and existing holds are not rewritten when settings change.

## Verification

See `TEST_RESULTS.md`, `SCREENSHOT_INDEX.md` and `VISUAL_QA_REPORT.md`.
