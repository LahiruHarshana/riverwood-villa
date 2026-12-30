# Bulk update rules

Bulk changes are previewed before confirmation.

## Base

Percentage and fixed adjustments calculate from the effective nightly rate snapshot captured at preview time.

## Operations

- Set a fixed nightly amount
- Increase or decrease by percentage, using integer basis points and half-up rounding
- Increase or decrease by a fixed amount
- Remove daily overrides
- Optional weekday filter

## Safety

- Preview is required.
- Apply requires explicit confirmation.
- Apply is atomic within a bounded batch.
- Idempotency keys prevent retry compounding.
- A stale preview fingerprint returns HTTP 409.
- Actor, timestamp and before/after values are recorded.
