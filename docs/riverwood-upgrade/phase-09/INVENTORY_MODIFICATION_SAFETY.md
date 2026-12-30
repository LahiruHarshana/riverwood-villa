# Phase 09 inventory modification safety

Date and room changes revalidate stay length, calendar restrictions and availability on the server before any write.

## Price decision

Apply requires an explicit `priceDecision`:

- `keep_original_snapshot`
- `record_staff_adjustment`

The original `total` and `pricingSnapshot` are preserved. A staff adjustment is stored as additional metadata and does not rewrite the historical snapshot.

## Legacy modifications

While Inventory V2 is disabled:

1. Only single-room legacy bookings can change dates or rooms.
2. Multi-unit and entire-villa modifications are rejected with `FEATURE_DISABLED`.
3. Overlapping nights already held by the same booking are kept.
4. New `roomBlocks` nights are acquired first.
5. Nights that are no longer needed are released only after the new nights are held.
6. A conflict aborts the transaction and leaves the original booking unchanged.

## V2 modifications

When Inventory V2 is enabled, date changes use `modifyReservationAllocation`, which acquires requested unit-nights before releasing nights that are no longer required. The reservation must already have a V2 allocation.

## Physical assignment

Assignment is available only when Inventory V2 is enabled and the reservation has stored items. Eligible units must be free for the complete stay. Conflicting assignments are rejected. The original assignment is kept if the change fails. Assignment changes are recorded as `room_assignment_change` events.

While Inventory V2 is disabled, assignment endpoints return `FEATURE_DISABLED` and the detail page explains that physical assignment is unavailable.
