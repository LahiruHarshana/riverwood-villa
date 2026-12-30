# Phase 01 — Rate Plans and Pricing Engine

## Principles

1. Rate plans are **admin-defined** (examples: Room Only, B&B, Non-refundable — not hard-coded).  
2. Server-side **quotation service** is authoritative.  
3. Bookings store **immutable pricing snapshots** (minor units + currency + FX).  
4. Deterministic precedence; no circular plan derivation.

## Rate plan fields

| Field | Type | Notes |
|-------|------|-------|
| name, internalCode, description | string | Code unique |
| applicableRoomTypeIds | ObjectId[] | Empty = none until set |
| appliesToEntireVilla | bool | |
| mealPlan | enum/string | `room_only`, `bb`, `hb`, `fb`, `custom`, … |
| cancellationPolicyId / embedded | | Reference settings policies |
| paymentPolicy | string | |
| refundable | bool | |
| pricingMode | enum | `fixed` \| `derived` |
| fixedNightlyMinor | int? | |
| deriveFromRatePlanId | ObjectId? | Parent plan |
| adjustmentType | enum? | `percent` \| `fixed_amount` |
| adjustmentValue | number? | percent or minor |
| occupancyPricing | object? | extras beyond base occupancy |
| childPricing | object? | |
| extraBedPricing | object? | |
| minStay, maxStay | int? | Plan-level |
| bookingWindow | { minDaysAhead, maxDaysAhead }? | |
| applicableDateRanges | [{ start, end }] | |
| applicableWeekdays | number[] | 0–6 |
| active | bool | |
| currency | string? | Override |

**Circular derivation prevention:** Graph of `deriveFromRatePlanId` must be DAG; max depth 3; validate on save.

## Pricing layers (precedence, high → low override)

1. **Manual admin override** on quotation (requires reason; logged)  
2. **Daily rate override** (`dailyRates` for roomType + ratePlan + dateKey)  
3. **Seasonal rate** matching date (most specific season wins; conflict → error on config)  
4. **Weekend rule** if configured on season/plan  
5. **Rate plan fixed or derived nightly**  
6. **Room type base** (`basePriceMinor` / legacy `pricePerNight`)

Then apply:

7. Occupancy / extra guest charges  
8. Extra bed / baby cot charges  
9. Discounts (explicit)  
10. Taxes & service charges from settings (if configured; default 0 until owner sets)  

**Currency:** Resolve amount in quote currency; if currency-specific override missing, convert from base using **manual** exchange rate table in settings (see currency doc).

## Quotation service contract

```
quoteStay({
  lines: [{ roomTypeId | villaConfigId, ratePlanId, quantity, guests }],
  checkInKey, checkOutKey,
  currency,
}): QuoteResult

QuoteResult {
  currency, nights, lines: [{
    nightlyBreakdown: [{ dateKey, amountMinor, source }],
    lineSubtotalMinor, taxesMinor, serviceMinor, totalMinor
  }],
  subtotalMinor, taxesMinor, serviceChargesMinor, grandTotalMinor,
  exchangeRateUsed, baseCurrency, quoteId, quotedAt, expiresAt?
}
```

On booking create: persist entire `QuoteResult` (+ plan names) as `pricingSnapshot`. Later rate changes **do not** mutate historical bookings.

## Worked examples (synthetic)

### Example A — Base only

- Room type base: **USD 95.00** (`9500` minor)  
- Plan: Room Only fixed = base  
- Stay: 3 nights  
- **Total: USD 285.00** (`28500`)

### Example B — Derived non-refundable

- Base 9500 minor  
- Plan: −10% derived  
- Nightly: 8550 × 3 = **25650** minor USD  

### Example C — LKR override

- Base currency USD; daily override LKR **30,000.00** for date  
- Quote currency LKR → use override; snapshot stores LKR amounts + FX to base used for reporting  

**Do not treat these as real property rates.**

## Taxes / deposits

Rates engine **reads** tax % and deposit rules from `bookingSettings`. Until owner configures, tax/service = **0** (current behavior). Deposits are payment-tracking concerns, not auto-marking paid.