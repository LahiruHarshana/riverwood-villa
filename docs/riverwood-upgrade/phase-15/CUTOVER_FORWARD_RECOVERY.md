# Phase 15 cutover and forward-recovery plan

This is a plan for a later Phase 16. Phase 15 did not execute it.

## Before any flag change

1. Take an owner-operated backup and export `rooms`, `bookings`, `roomBlocks` and `analytics`.
2. Keep `PUBLIC_BOOKING_V2`, `INVENTORY_V2` and `PUBLIC_RATE_PLANS` off.
3. Create production indexes only after backup.
4. Complete mapping approval with real room numbers.
5. Run migration dry-run against a restored copy, never as a surprise write to production.
6. Reconcile matched, missing, ambiguous, orphan and conflict counts.
7. Apply migration only after the dry-run is clean.
8. Compare legacy active blocks with V2 active nights as evidence. Do not add the two counts.

## Cutover

1. Enable Inventory V2 only with `INVENTORY_V2_PRODUCTION_CUTOVER=approved` and readiness checks passing.
2. Keep public V2 booking and public rate-plan sales off until separately approved.
3. Watch allocation conflicts, pending holds and payment ledger writes.

## Rollback and forward recovery

| Stage | Recovery |
| --- | --- |
| Before V2 reads | Turn the flag off. Legacy `roomBlocks` remain the authority. |
| After any V2 booking write | Do not turn the flag off as a rollback. V2 bookings do not dual-write `roomBlocks`. Stop sales and forward-fix `inventoryNights`. |
| After multi-unit or villa bookings | Do not restore the legacy `roomId` unique index. Forward-fix conflicts. Restore from backup only as a last resort. |

If a payment or notification write fails after inventory commit, keep the reservation and retry the outbox. Do not roll back a confirmed allocation because a provider failed.
