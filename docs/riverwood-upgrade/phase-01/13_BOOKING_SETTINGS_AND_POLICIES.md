# Phase 01 — Booking Settings and Policies

**Route:** `/admin/settings/booking`  
**Storage:** `bookingSettings` singleton.

## Settings groups

### Reservation / confirmation

| Key | Type | Initial default |
|-----|------|-----------------|
| confirmationMode | `manual` \| `automatic` | `manual` |
| pendingHoldEnabled | bool | `true` |
| pendingHoldDurationHours | number \| null | `null` (no expiry — legacy) |
| pendingHoldExtendable | bool | `true` |
| autoExpirePending | bool | `false` until duration set |
| reservationLeadTimeHours | number | `0` |
| allowSameDayBooking | bool | `true` |
| minStayNights | number | `1` |
| maxStayNights | number | `30` |
| checkInTime | string | **unset until owner confirms** — UI placeholder |
| checkOutTime | string | **unset until owner confirms** |
| propertyTimezone | string | unset / `Asia/Colombo` suggested |
| entireVillaEnabled | bool | `true` |
| multiRoomEnabled | bool | `true` |

### Payment / currency

| Key | Default |
|-----|---------|
| paymentMethods | `[pay_at_property, bank_transfer]` |
| baseCurrency | `USD` |
| supportedCurrencies | `[USD, LKR]` |
| exchangeRates | manual map `{ pair, rate, updatedAt }` |
| depositEnabled | false until configured |
| depositPercent | null |

### Children / extras / cancellation / taxes

Stored as structured policy objects; **empty/zero until owner sets**. Do not invent tax %.

### Notifications

Flags: email guest on create/confirm/cancel; WhatsApp admin on create; etc. Reuse Resend/Meta.

## Pending hold expiry (not Mongo TTL-only)

1. On create: if duration set → `holdExpiresAt = now + duration`.  
2. Scheduled job / on-demand sweeper (Next.js route cron or external scheduler): find `pending` where `holdExpiresAt < now`.  
3. Transaction: status → `expired`; release inventory; write `reservationEvents`.  
4. Documents remain for audit.

## Settings change while pending exists

| Change | Effect |
|--------|--------|
| Switch to automatic | Applies to **new** bookings only |
| Enable expiry | Existing pending without `holdExpiresAt` unchanged unless admin “apply to open holds” |
| Disable holds | New bookings: if auto-confirm, confirm immediately; if manual without hold — **not recommended**; require explicit policy |
| Currency/base change | New quotes only; historical snapshots intact |

## Unconfirmed policies

Check-in/out times, taxes, deposits, cancellation tiers, child ages → remaining decisions; settings UI allows entry without hard-coding false values in engine (treat missing as “not enforced” except maxStay 30 legacy).