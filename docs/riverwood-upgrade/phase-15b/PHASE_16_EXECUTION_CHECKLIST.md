# Phase 16 execution checklist

Phase 15B prepared this checklist only. None of these steps were run. Production authorization is required wherever marked.

Keep `PUBLIC_BOOKING_V2`, `INVENTORY_V2`, `PUBLIC_RATE_PLANS` and `INVENTORY_V2_PRODUCTION_CUTOVER` off until the matching checkpoint is approved.

## 1. Backup verification

- [ ] Owner-operated MongoDB backup of `rooms`, `bookings`, `roomBlocks` and `analytics`
- [ ] Restore rehearsal onto an isolated copy
- [ ] Record backup timestamp, operator and restore evidence

**Production authorization required:** yes. Backup and restore use production data.

## 2. Production indexes

- [ ] Confirm backup completed
- [ ] Create Inventory V2, reservation, calendar, rate-plan and pricing indexes in a maintenance window
- [ ] Verify unique occupancy constraints before any V2 write

**Production authorization required:** yes. Index creation writes to production.

## 3. Mapping approval

- [ ] Owner supplies the real physical room map and room numbers
- [ ] Staff record the map in admin
- [ ] Explicit mapping approval; no inferred or invented numbers
- [ ] `physicalMappingApproved` remains false until that approval

**Production authorization required:** yes. Mapping approval changes production inventory configuration.

## 4. Dry-run reconciliation

- [ ] Run migration dry-run against a restored copy, never as a surprise production write
- [ ] Reconcile matched, missing, ambiguous, orphan and conflict counts
- [ ] Compare legacy active blocks with proposed V2 nights as evidence; do not add the two counts
- [ ] Stop if any ambiguous historical allocation remains

**Production authorization required:** yes for reading a restored production copy. The dry-run itself must not write production.

## 5. Write cutover

- [ ] Apply migration only after a clean dry-run
- [ ] Enable Inventory V2 only with `INVENTORY_V2_PRODUCTION_CUTOVER=approved` and readiness checks passing
- [ ] Keep public V2 booking and public rate-plan sales off until separately approved
- [ ] Confirm owner decisions for rates, taxes, deposits, cancellation, child ages, FX, bank instructions, hold duration and notifications before those workflows go live

**Production authorization required:** yes. This is the production write cutover.

## 6. Monitoring

- [ ] Watch allocation conflicts, pending holds and payment ledger writes
- [ ] Watch notification outbox failures
- [ ] Watch sitemap generation errors so room URLs are not dropped silently
- [ ] Keep a named operator on duty through the first booking cycle

**Production authorization required:** yes. Monitoring observes production traffic and data.

## 7. Forward recovery

- [ ] Before V2 reads: turn the flag off; legacy `roomBlocks` remain the authority
- [ ] After V2 reads but before multi-unit bookings: turn the flag off only if dual-write kept `roomBlocks` complete, then reconcile
- [ ] After multi-unit or villa bookings: do not restore the legacy `roomId` unique index; forward-fix conflicts
- [ ] Restore from backup only as a last resort
- [ ] If a payment or notification write fails after inventory commit, keep the reservation and retry the outbox

**Production authorization required:** yes. Recovery actions change production flags or data.

Do not deploy, push, migrate production or start Phase 16 from Phase 15B.
