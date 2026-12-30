# Phase 16A monitoring and forward-recovery runbook

Use this runbook only after the matching Phase 16 checkpoint is signed. Phase 16A did not start production monitoring.

Named on-duty operator: ______________________

Keep a written log of every signal, count and action.

## Monitoring signals

### Allocation conflicts

Watch:

- API responses with `INVENTORY_CONFLICT`
- Admin readiness `conflicting_allocations` in `conflict`
- Active `inventoryNights` grouped by `unitId` + `dateKey` with count greater than 1
- Villa stays that did not occupy every included unit-night
- Multi-room writes that left a partial allocation

Action: stop new sales for the affected dates, keep the successful reservation, and forward-fix the conflicting night. Do not delete a confirmed allocation to hide the conflict.

### Pending holds

Watch:

- Bookings with `status: pending` and `holdExpiresAt`
- Active `inventoryNights` with `allocationType: pending_hold`
- Holds whose `holdExpiresAt` is in the past and still active
- `pendingHoldDurationHours: null`, which means holds do not expire

`runPendingHoldExpiration` is not scheduled by the current application. If auto-expiry is later enabled, an operator must run or schedule expiry and confirm released nights.

Action: confirm or cancel pending holds deliberately. Do not assume expiry has run.

### Payments

Watch:

- `payments` inserts and reversals
- Booking `paymentStatus` remaining `unpaid` after a recorded payment
- Duplicate payment `reference` or `idempotencyKey` errors
- Quoted snapshot totals changing after a payment, which must not happen

Action: keep the reservation. Retry or reverse the ledger row. Do not roll back inventory because a payment write failed.

### Notifications

Watch:

- `notificationOutbox` rows with `status: failed` or `delivery_unknown`
- `attempts` approaching 3
- Provider errors after a successful booking or payment commit
- Admin retry at `POST /api/admin/notifications/[id]/retry`

Action: keep the reservation and payment. Retry the outbox row. Reservation and payment commits must survive provider failure.

### Sitemap

Watch:

- `/sitemap.xml` HTTP errors
- Logs containing `Sitemap room lookup failed`
- Sitemap timeout after 15 seconds
- Published room URLs missing after a successful lookup

Empty catalogues may publish static URLs only. Lookup failure must fail the request. Do not restore a silent fallback that drops room URLs.

Action: repair database access or room publication, then regenerate the sitemap. Do not publish a sitemap that omitted rooms after a timeout.

## Forward recovery

| Stage | Recovery |
| --- | --- |
| Before any V2 read | Leave flags off. Legacy `roomBlocks` remain the authority. |
| After indexes or mapping, before V2 reads | Keep flags off. Repair configuration. Do not apply migration writes until checkpoint D. |
| After any V2 booking write | V2 bookings do not dual-write `roomBlocks`. Turning `INVENTORY_V2` off is not a safe rollback. Stop sales and forward-fix `inventoryNights`. |
| After multi-unit or villa bookings | Do not restore the legacy `roomId` unique index. Forward-fix conflicts. |
| Payment or notification failure after inventory commit | Keep the reservation. Retry payment recording or the notification outbox. |
| Last resort | Restore from the checkpoint A backup only with owner authorization, and only after recording every booking written since the backup. |

## Stop conditions during recovery

Stop and escalate to the owner if:

- missing, ambiguous, orphan or conflicting allocations reappear
- pending holds occupy nights with no matching booking
- payment ledger totals disagree with recorded rows
- sitemap generation fails
- a proposed rollback would drop V2 allocations or restore the legacy unique room-night index after multi-unit sales
