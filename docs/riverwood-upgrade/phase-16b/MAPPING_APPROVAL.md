# Phase 16B mapping approval

## Why explicit approval did not set readiness

`updateInventoryMapping` wrote listing `approvalStatus: approved` and recorded `approvedAt` / `approvedBy` on the room. The `approved` branch never set `bookingSettings.physicalMappingApproved` to `true`.

The non-approved branch did set that flag to `false`. Settings save preserved the current value and could not turn it on. Isolated tests previously wrote `physicalMappingApproved: true` directly into the database.

Readiness therefore stayed blocked even after an owner approved every listing.

## Corrected behaviour

Approval now:

- requires `mappingVersion` and rejects a stale version
- rejects an empty, archived or conflicting proposal before treating the listing as approved
- records actor and timestamp on the listing
- sets `physicalMappingApproved` to `true` only after the complete mapping passes validation
- records `physicalMappingApprovedBy` and `physicalMappingApprovedAt`
- leaves the readiness flag false while any occupied listing is still unapproved

Complete mapping means every listing with configured units, bookings or active legacy blocks is approved, with no orphan bookings and no duplicate unit assignments.

Invalidating a mapping still clears `physicalMappingApproved`.
