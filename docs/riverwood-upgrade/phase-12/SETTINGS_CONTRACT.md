# Phase 12 settings contract

Storage remains the `bookingSettings` singleton. Reads go through `getBookingSettings`. Missing documents return legacy-compatible defaults and are not written on read.

## Saved fields

| Group | Fields | Default |
| --- | --- | --- |
| Confirmation | `confirmationMode` | `manual` |
| Holds | `pendingHoldEnabled`, `pendingHoldDurationHours`, `pendingHoldExtendable`, `autoExpirePending` | holds on, duration `null`, auto-expire off |
| Times | `checkInTime`, `checkOutTime`, `propertyTimezone` | times unset, timezone `Asia/Colombo` |
| Occupancy | `adultAgeMin`, child and infant maxima, guest-count flags | ages unset |
| Stay | `minStayNights`, `maxStayNights` | `1` and `30` |
| Modes | `multiRoomEnabled`, `entireVillaEnabled` | multi-room on, villa off |
| Payments | `paymentMethods` | Pay at Property and Bank Transfer |
| Currency | `baseCurrency`, `supportedCurrencies`, `exchangeRates` | USD base, USD/LKR display, no invented FX |
| Charges | `taxPercent`, `serviceChargePercent`, deposit fields | unset / deposit off |
| Bank transfer | owner-entered bank fields | all unset |
| Cancellation / no-show | summary and penalty fields | unset |
| Notifications | guest email and admin WhatsApp flags | current operational defaults |

Unspecified financial policies stay `null`. The UI does not invent tax, deposit, FX or bank details.

## API

All endpoints require an authenticated admin session.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/settings/booking` | Current settings, policy status and public-policy boundary |
| PUT | `/api/admin/settings/booking` | Confirmed save with `expectedVersion` |
| POST | `/api/admin/settings/booking/preview` | Effective-policy preview; no writes |
| GET | `/api/admin/settings/booking/history` | Redacted change history |

Save requires `confirm: true`. A stale `expectedVersion` returns `STALE_VERSION`. Invalid input returns `VALIDATION_ERROR`. Attempts to activate Inventory V2, public booking policy, automatic confirmation or public rate plans return `FEATURE_DISABLED`.

## Validation

- Stay minimum cannot exceed stay maximum
- Auto-expire requires holds and a duration
- Enabled deposits require a recorded percent
- Infant age must be below child age; adult minimum age must be above child age
- Times must be `HH:MM`
- FX rates must convert two currencies and be greater than zero
- Timezone must remain `Asia/Colombo`

## Preview scenarios

The preview covers an individual-room request, a pending hold deadline, a child occupancy example, a deposit and cancellation example, and an entire-villa request. Missing times, ages, FX, deposit, cancellation and V2 prerequisites are flagged.
