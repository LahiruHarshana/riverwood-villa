# Phase 01 — Payment and Currency

## Payment methods (confirmed)

- `pay_at_property`  
- `bank_transfer`  

Selecting a method on the public form **does not** mark the reservation paid.

## Payment statuses

`unpaid` → `partially_paid` → `paid` → `partially_refunded` / `refunded`

Derived from sum of `payments` ledger (recorded minus reversed) vs booking `grandTotalMinor` in booking currency (convert if payment currency differs using **snapshot** rate at payment time).

## Payment record fields

amountMinor, currency, method, paidAt, reference, bankTransferReference, notes, recordedByUid, status recorded|reversed, linked bookingId.

## Currency architecture

| Concept | Design |
|---------|--------|
| Supported | USD, LKR |
| Base currency | `bookingSettings.baseCurrency` |
| Money storage | Integer minor units + ISO currency |
| Exchange rates | Manual admin table; never invent rates |
| Public selection | Guest may view/quote in supported currency |
| Overrides | Optional LKR/USD specific daily prices |
| Booking snapshot | currency, amounts, exchangeRateToBase, baseCurrency |
| Reporting | Convert with booking snapshot rate or current rate toggle (report UI) |

### Missing / invalid FX

- Quote in non-base currency without rate → **400** `EXCHANGE_RATE_REQUIRED`  
- Rate ≤ 0 → reject  
- Rate change → affects new quotes only  

### Rounding

Half-up to minor unit after each night line; sum lines for total (no float accumulation).

## Bank transfer

Admin records payment with bank reference when funds received. Guest email may include instructions (template; bank details from settings — owner-provided).