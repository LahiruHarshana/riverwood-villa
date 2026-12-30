# Pricing precedence

Nightly accommodation is resolved in this order, highest first:

1. Authorized admin quote override with a reason
2. Daily override for the room type or villa, rate plan and date
3. Seasonal rate with the highest priority
4. Weekend adjustment, according to the stacking policy
5. Rate plan calculation, including derived parent chains
6. Room or villa base rate

Then:

7. Occupancy extras
8. Configured taxes and service charges

## Derived plans

A derived child recalculates from the parent nightly amount after the parent has applied its own override, season and weekend rules. A child daily override replaces the derived amount. A child season applies after derivation.

## Weekend stacking

- `after_season`: apply weekend after the seasonal amount
- `skip_when_season`: skip weekend when a season applies
- `skip_when_override`: skip weekend when a daily override applies

Daily overrides always win. Weekend is applied at most once per night.

## Rounding

Integer minor units and basis points. Percentage adjustments round half-up per night. Negative or zero nightly results are rejected and never clamped.

## Explanation

Every calculated night returns date, base rate, season, weekend, daily override, derived adjustment, occupancy extras, final amount, source and rounding policy.
