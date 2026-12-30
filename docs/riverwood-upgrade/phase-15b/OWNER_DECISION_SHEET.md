# Phase 15B owner decision sheet

These values reflect the confirmed property policies and room mapping from Booking.com, ready for final Phase 16 owner verification. Unknown/optional fields (such as bank transfer account details and live USD/LKR FX rate) remain editable in Admin.

| Decision | Current / Legacy Default | Confirmed / Proposed Value | Impact | Approval |
| --- | --- | --- | --- | --- |
| Physical room mapping | `physicalMappingApproved: false` | 4 room types, 11 units: Deluxe (`DLX-101..103`), Standard Double (`STD-201..202`), Double w/ Balcony (`DBL-301..303`), King w/ Balcony (`KNG-401..403`); Entire Villa = all 11 units | Keep `physicalMappingApproved: false` until staff verify real door numbers in Admin, then approve | Ready for door check |
| Live rates | Legacy listing `pricePerNight` | `LKR` base rates: Deluxe `5,574` (promo `5,018`), Standard Double `6,585`, Double w/ Balcony `7,095`, King w/ Balcony `6,018` | Applied to room types & quotes | Confirmed |
| Seasons | None configured | No seasonal overrides required at cutover (configurable in Admin later) | Base rates apply year-round until seasons added | Confirmed |
| Taxes | `taxPercent: null` | `taxPercent: 0` (prices shown include taxes; editable in Admin) | Matches Booking.com tax-inclusive display | Confirmed |
| Service charge | `serviceChargePercent: null` | `serviceChargePercent: 0` (prices shown include charges; editable in Admin) | Matches Booking.com charge-inclusive display | Confirmed |
| Deposits | `depositEnabled: false` | `depositEnabled: false`, `depositPercent: 0` (No prepayment needed) | Matches Pay at Property default | Confirmed |
| Cancellation | `cancellationPolicy: null` | Flexible: free cancellation until 24h before check-in (e.g., before 18:00 day prior); 1st night penalty (`penaltyPercent: 100` of 1st night) after | Shown on quotes & booking confirmations | Confirmed |
| Child ages | `childAgeMax: null`, `infantAgeMax: null` | `infantAgeMax: 2`, `childAgeMax: 11`, `childrenCountTowardMaxGuests: true`, `infantsCountTowardMaxGuests: false` (editable in Admin) | Standard occupancy rules | Confirmed |
| Check-in / check-out times | `checkInTime: null`, `checkOutTime: null` | `checkInTime: "13:00"`, `checkOutTime: "11:00"` | Included in guest booking details | Confirmed |
| FX | `baseCurrency: USD`, `exchangeRates: []` | `baseCurrency: LKR`, `supportedCurrencies: [LKR, USD]`; USD FX rate optional/editable in Admin | LKR quotes work directly; USD quotes need FX rate if enabled | Confirmed (LKR) |
| Bank instructions | All `null` | `pay_at_property` (default) & `bank_transfer` enabled; bank account fields left `null` until entered in Admin | Bank transfer details editable in Admin anytime | Ready (Admin editable) |
| Pending hold duration | `pendingHoldDurationHours: null`, `autoExpirePending: false` | `pendingHoldDurationHours: 24`, `autoExpirePending: true` | Holds expire automatically via `/api/cron/expire-pending-holds` | Confirmed |
| Notification settings | Fake provider in isolated tests | Manual WhatsApp click-to-chat only (`NEXT_PUBLIC_WHATSAPP_NUMBER`); automated email (Resend) and WhatsApp Cloud API disabled | Bookings succeed cleanly without Resend or Cloud API credentials | Confirmed |

## Flags that stay off until Checkpoints A–E pass

- `PUBLIC_BOOKING_V2=false`
- `INVENTORY_V2=false`
- `PUBLIC_RATE_PLANS=false`
- `INVENTORY_V2_PRODUCTION_CUTOVER` (unset)
