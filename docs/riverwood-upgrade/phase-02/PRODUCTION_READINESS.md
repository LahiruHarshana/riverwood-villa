# Production Readiness — Phase 02

## Not ready for V2 activation

Blockers:

1. `INVENTORY_V2` must remain `false`  
2. `INVENTORY_V2_PRODUCTION_CUTOVER` not approved  
3. Physical room mapping not owner-approved  
4. Migration reconciliation not run against business data  
5. Admin allowlist/claims must be verified in target environment  
6. No production index creation performed in this phase  
7. Public booking still on legacy `roomBlocks` (intentional)

## Safe to merge / deploy foundation code?

**Conditional:** Deploying Phase 02 code with `INVENTORY_V2=false` preserves legacy booking if:

- `ADMIN_UID_ALLOWLIST` or admin claims are configured (otherwise admin APIs return 403)  
- Existing env vars unchanged  

## Recovery

If V2 were wrongly enabled: restore from backup; do not rely on flag-off after multi-unit writes. See migration runbook.