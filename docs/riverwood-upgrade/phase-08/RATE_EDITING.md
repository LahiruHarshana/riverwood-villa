# Rate editing

Single-cell editing writes a daily override. It does not change the room base rate.

## Flow

1. Staff open a rate cell.
2. The server returns the Phase 07B breakdown.
3. Staff preview a proposed override.
4. Save uses optimistic concurrency. A stale version returns HTTP 409.
5. Removing an override restores seasonal, weekend, rate-plan and base-rate resolution.

## Display

Each cell shows the effective nightly amount, currency and source label such as Base rate, Seasonal, Daily override or Derived.
