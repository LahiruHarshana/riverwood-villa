# Phase 13 public API contracts

Production keeps `PUBLIC_BOOKING_V2=false`. The contracts below describe both the preserved legacy path and the gated upgrade.

## GET `/api/booking/config`

Always available. Returns the active gates, inventory authority, payment methods, occupancy age bands and honest unavailable-product reasons.

## GET `/api/availability`

Legacy query remains `checkIn`, `checkOut`, `guests`.

When `PUBLIC_BOOKING_V2` is off and Inventory V2 is off, the response stays:

```json
{ "checkIn", "checkOut", "guests", "nights", "rooms": [] }
```

When the public booking gate is on, additive fields include `adults`, `children`, `infants`, `inventoryAuthority`, `notices` and `unavailableProducts`. Multi-room and villa searches while Inventory V2 is off return no sellable rooms and an honest unavailable reason.

## POST `/api/quotes`

Enabled only when `PUBLIC_BOOKING_V2` or Inventory V2 is on.

Request: dates, occupancy, room or villa selection, optional currency.

Response includes `quoteId`, `version`, `expiresAt`, nightly amounts, tax state, total, notices and `confirmationMode: "manual"`. Missing FX returns `EXCHANGE_RATE_REQUIRED`. Unrecorded tax is reported as `unconfigured`; the total is the accommodation subtotal only.

## POST `/api/bookings`

Legacy single-room body remains accepted:

```json
{
  "roomId": "...",
  "guestName": "...",
  "guestEmail": "...",
  "guestPhone": "...",
  "checkIn": "YYYY-MM-DD",
  "checkOut": "YYYY-MM-DD",
  "guests": 2,
  "paymentMethod": "pay_at_hotel"
}
```

Success remains `{ "bookingId", "status": "pending" }`.

Gated submits may include `quoteId`, `adults`, `children` and `Idempotency-Key`. The server ignores any browser total. A changed quote returns `PRICE_CHANGED`. An expired quote returns `QUOTE_EXPIRED`. A concurrent conflict returns 409. Multi-room and villa writes while Inventory V2 is off return `FEATURE_DISABLED`.

Automatic confirmation is not activated. New public bookings stay pending.
