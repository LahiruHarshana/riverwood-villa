# Phase 16A approval checkpoints

Each checkpoint is separate. Later checkpoints stay closed until the earlier signed checkpoint and the owner sign-off form are complete. Phase 16A signed none of these.

Keep `PUBLIC_BOOKING_V2`, `INVENTORY_V2`, `PUBLIC_RATE_PLANS` and `INVENTORY_V2_PRODUCTION_CUTOVER` off until the matching checkpoint.

## Checkpoint A — production backup and restored-copy access

**Status:** open. Not approved.

Authorize the database operator to:

- take an owner-operated backup of production `rooms`, `bookings`, `roomBlocks`, `analytics`, `roomUnits` and `bookingSettings`
- restore that backup onto an isolated `riverwood_test_inventory_*` copy
- read the restored copy for count checks and dry-run reconciliation

Do not authorize production writes, index creation or mapping approval in this checkpoint.

| Evidence required | Recorded |
| --- | --- |
| Backup timestamp | |
| Backup operator | |
| Collections and document counts | |
| Restore target database name | |
| Restored counts match backup | |
| Owner signature / date | |

## Checkpoint B — production index creation

**Status:** open. Not approved. Requires checkpoint A.

Authorize creation of Inventory V2 indexes on production, and a separately written procedure for reservation, calendar, rate-plan and pricing indexes. Current rate-plan, calendar, reservation and pricing helpers refuse non-test databases.

Verify `uniq_active_unitId_dateKey` before any V2 write. Do not treat a hung index script as success.

| Evidence required | Recorded |
| --- | --- |
| Checkpoint A signed | |
| Maintenance window | |
| Index verification output | |
| Unique occupancy constraint present | |
| Owner signature / date | |

## Checkpoint C — physical mapping approval

**Status:** open. Not approved. Requires owner room numbers on the sign-off form.

Authorize staff to record the real listing-to-unit map and the owner to approve it. Do not invent room numbers.

Current application code can mark listing rows approved and can set `physicalMappingApproved` to `false`. It does not set `physicalMappingApproved` to `true`. A later approved procedure is required before Inventory V2 readiness can pass.

| Evidence required | Recorded |
| --- | --- |
| Owner room map attached | |
| Every listing with bookings mapped | |
| No duplicate unit assignment | |
| No orphan booking groups | |
| `physicalMappingApproved` procedure agreed | |
| Owner signature / date | |

## Checkpoint D — migration write cutover

**Status:** open. Not approved. Requires checkpoints A–C.

Authorize `--apply` only after:

- dry-run on the restored copy exits 0
- extra reconciliation shows missing 0, ambiguous 0, orphan 0, conflict 0
- unique indexes are verified
- apply target is explicitly named

Stop if apply exits 0 but night count is lower than block count.

| Evidence required | Recorded |
| --- | --- |
| Dry-run report | |
| Extra reconciliation report | |
| Apply target database | |
| Post-apply block count | |
| Post-apply night count | |
| Counts equal as evidence only | |
| Owner signature / date | |

## Checkpoint E — Inventory V2 activation

**Status:** open. Not approved. Requires checkpoint D.

Authorize `INVENTORY_V2=true` and `INVENTORY_V2_PRODUCTION_CUTOVER=approved` only after readiness blockers are closed, including a real `physicalMappingApproved: true` and a completed migration reconciliation.

Public V2 booking and public rate-plan sales stay off.

Current code does not dual-write `roomBlocks` after V2 is enabled. Turning the flag off later is not a safe rollback.

| Evidence required | Recorded |
| --- | --- |
| Readiness blockers closed | |
| Dual-write absence acknowledged | |
| Named on-duty operator | |
| Owner signature / date | |

## Checkpoint F — public V2 booking and rate-plan sales activation

**Status:** open. Not approved. Requires checkpoint E and completed commercial fields on the sign-off form.

Authorize `PUBLIC_BOOKING_V2` only after rates, taxes, deposits, cancellation, child ages, FX, bank details, hold duration and notification channels are signed.

Authorize `PUBLIC_RATE_PLANS` only as a later separate owner decision. Admin rate-plan activation alone must not sell a plan.

| Evidence required | Recorded |
| --- | --- |
| Commercial sign-off complete | |
| Public V2 booking approved | |
| Public rate-plan sales approved or left off | |
| Owner signature / date | |
