# Phase 16A owner sign-off form

Pre-populated with confirmed Booking.com property policies, 11-unit room mapping, and LKR base rates. Keep `physicalMappingApproved: false` until real door numbers are verified in Admin. Production feature flags stay off until Checkpoints A–E are complete.

Source sheet: `docs/riverwood-upgrade/phase-15b/OWNER_DECISION_SHEET.md`.

## Property and inventory

| Item | Owner value | Approved |
| --- | --- | --- |
| Physical room numbers and listing-to-unit map | Deluxe Room (`DLX-101`, `DLX-102`, `DLX-103`); Standard Double Room (`STD-201`, `STD-202`); Double Room with Balcony (`DBL-301`, `DBL-302`, `DBL-303`); King Room with Balcony (`KNG-401`, `KNG-402`, `KNG-403`) | Pending door check |
| Entire-villa included units | All 11 physical units above (`DLX-101..103`, `STD-201..202`, `DBL-301..303`, `KNG-401..403`) | Yes |
| Check-in time | `13:00` (1:00 PM) | Yes |
| Check-out time | `11:00` (11:00 AM) | Yes |

## Commercial terms

| Item | Owner value | Approved |
| --- | --- | --- |
| Live nightly rates by listing | Deluxe: `LKR 5,574` (promo `LKR 5,018`); Standard Double: `LKR 6,585`; Double w/ Balcony: `LKR 7,095`; King w/ Balcony: `LKR 6,018` | Yes |
| Season names, dates and amounts | None at launch (base rates apply; configurable in Admin) | Yes |
| Tax percent | `0%` (tax-inclusive pricing; editable in Admin) | Yes |
| Service charge percent | `0%` (charge-inclusive pricing; editable in Admin) | Yes |
| Deposit enabled and percent | `depositEnabled: false`, `depositPercent: 0` (No prepayment needed) | Yes |
| Cancellation summary, free-cancel hours and penalty | Flexible: free cancellation until `24` hours before check-in (e.g., before 18:00 day prior); 1st night penalty thereafter | Yes |
| Child age maximum | `11` (editable in Admin) | Yes |
| Infant age maximum | `2` (editable in Admin) | Yes |
| USD/LKR exchange-rate source and updater | Base currency `LKR`; optional USD FX rate editable in Admin | Yes |
| Bank name | *(Editable in Admin Settings)* | Pending |
| Account name | *(Editable in Admin Settings)* | Pending |
| Account number | *(Editable in Admin Settings)* | Pending |
| Branch | *(Editable in Admin Settings)* | Pending |
| Bank-transfer instructions | *(Editable in Admin Settings)* | Pending |
| Pending hold duration (hours) | `24` | Yes |
| Auto-expire pending holds | `true` (via `/api/cron/expire-pending-holds` + `CRON_SECRET`) | Yes |

## Notifications

| Item | Owner value | Approved |
| --- | --- | --- |
| Live email channel | Disabled (no automated Resend email required) | Yes |
| Live WhatsApp channel | Manual click-to-chat only (`NEXT_PUBLIC_WHATSAPP_NUMBER`; no Cloud API) | Yes |
| Payment-recorded notice | Disabled / manual via WhatsApp click-to-chat | Yes |
| Pre-arrival notice | Disabled / manual via WhatsApp click-to-chat | Yes |

## Named operators

| Role | Name | Contact |
| --- | --- | --- |
| Owner | | |
| Database operator | | |
| Application operator | | |
| On-duty monitor for first booking cycle | | |

## Sign-off

I confirm that these values are accurate and that production feature flags remain off until Checkpoints A–E are completed.

Owner signature: ______________________  Date: ______________

Database operator signature: ______________________  Date: ______________

Application operator signature: ______________________  Date: ______________
