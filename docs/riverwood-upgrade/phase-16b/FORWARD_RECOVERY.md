# Phase 16B forward-recovery runbook

V2 bookings do not dual-write `roomBlocks`. Public booking, manual booking and reservation status changes write `inventoryNights` only while `INVENTORY_V2` is enabled.

After a V2 booking write, switching `INVENTORY_V2` back to false is not a safe rollback. Legacy availability would ignore the V2 allocations and could resell occupied nights.

## Stop sales

Stop new sales immediately if any of these occur after V2 writes begin:

- `INVENTORY_CONFLICT` responses
- duplicate active `unitId` + `dateKey` allocations
- pending holds with no matching booking
- a proposed flag rollback to legacy `roomBlocks`
- a proposal to restore the legacy `roomId` unique index after multi-unit or villa bookings

Keep confirmed reservations. Do not delete a V2 allocation to make a rollback look clean.

## Forward recovery

1. Leave `PUBLIC_BOOKING_V2` and `PUBLIC_RATE_PLANS` off unless separately approved.
2. Keep Inventory V2 as the booking authority after the first V2 write.
3. Reconcile `inventoryNights` against bookings. Repair the conflicting or missing night.
4. If a payment or notification write fails after inventory commit, keep the reservation and retry the ledger or outbox.
5. Restore from backup only as a last resort, with owner authorization, and only after recording every booking written since the backup.

## Before any V2 write

Flags may still be turned off. Legacy `roomBlocks` remain the authority only while no V2 booking write has occurred.

## Legacy payments ledger note

Historical bookings created before the `payments` ledger was introduced do not have rows in the `payments` collection (their `paymentStatus` / `paymentMethod` fields remain on `bookings` only). Until staff record ledger entries for those historical stays in Admin, legacy bookings will show an empty payment ledger history; do not fabricate synthetic ledger rows during migration.
