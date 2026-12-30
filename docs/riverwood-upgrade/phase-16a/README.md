# Phase 16A production preflight package

This package is for owner review. It does not authorize production access, deployment, index creation, mapping approval, migration writes or feature-flag changes.

## Contents

| File | Purpose |
| --- | --- |
| `OWNER_SIGNOFF_FORM.md` | Concise owner sign-off. Unknown commercial values stay blank. |
| `CUTOVER_COMMAND_REVIEW.md` | Every cutover command and script, with production read/write risk. |
| `BACKUP_MIGRATION_REHEARSAL.md` | Isolated synthetic backup, restore and migration evidence. |
| `BACKUP_MIGRATION_REHEARSAL.json` | Machine-readable rehearsal output. |
| `APPROVAL_CHECKPOINTS.md` | Six separate production approval gates. |
| `MONITORING_FORWARD_RECOVERY.md` | Monitoring signals and forward-recovery actions. |
| `GO_NO_GO.md` | Preflight readiness. Production activation remains no-go. |

## Isolated rehearsal command

```bash
node scripts/phase16a-isolated-preflight.mjs
```

The rehearsal uses an in-memory replica set only. It does not read `MONGODB_URI` for a live cluster.

## Flags that stay off

- `PUBLIC_BOOKING_V2`
- `INVENTORY_V2`
- `PUBLIC_RATE_PLANS`
- `INVENTORY_V2_PRODUCTION_CUTOVER`
