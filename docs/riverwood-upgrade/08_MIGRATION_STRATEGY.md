# Section 14 — Data Migration and Compatibility

**Phase 00:** Conceptual only — no scripts executed.

## Mapping inventory

| Existing | Target (proposed) |
|----------|-------------------|
| `rooms` document | `RoomType` (same collection, new fields) |
| Implicit 1:1 inventory | `roomUnits` with `roomTypeId`, default one unit per type |
| `bookings.roomId` | `roomTypeId` (+ optional `unitId` null) |
| `roomBlocks.roomId` | `roomTypeId` / optional `unitId` |
| Guest fields on booking | Link to `guests` collection by email hash or id |
| `paymentMethod`, `paymentStatus` | Retain; extend `payments` ledger |
| `source: website` | Channel enum |

## Edge cases

| Case | Handling |
|------|----------|
| Rooms missing shortDescription / sortOrder | Backfill from `description` / `0` (already done in serializers) |
| Reservations without unit assignment | Leave `unitId` null; assign later in admin |
| Historical bookings | Read-only; never recalculate totals |
| Future confirmed/pending | Freeze migration window or dual-write briefly |
| Unknown physical room numbers | Create units `TBD-1` until owner supplies map |
| Duplicate slugs in DB | Reconciliation script lists duplicates; manual fix |
| Room deleted but bookings exist | Migration flags orphan bookings; prevent new deletes |

## Schema change approach

1. **Additive only** in Phase 1–2: new collections `roomUnits`, `dailyRates`, optional `guests`.  
2. No rename of `rooms` collection initially (avoid downtime).  
3. New indexes created in `ensureMongoIndexes` with same pattern.

## Dry-run migration strategy

1. Export MongoDB collections to staging (owner-operated).  
2. Run transform in staging with counts report: rooms, bookings, blocks, orphans.  
3. Validate availability for sample dates against legacy API responses.  
4. Compare booking totals checksum.

## Backward compatibility

- Public APIs return superset fields (old clients ignore).  
- Admin UI feature-flagged sections.  
- Keep `lib/firestore/*` fetch paths stable or shim.

## Rollout

| Stage | Action |
|-------|--------|
| 0 | Backup production DB (owner) |
| 1 | Deploy read-only calendar + auth fix |
| 2 | Deploy unit records (hidden) |
| 3 | Deploy rate calendar (optional prices) |
| 4 | Switch pricing authority to daily rates with fallback |
| 5 | Admin manual booking |

## Rollback

- Feature flags off → revert to base price + existing blocks logic.  
- New collections ignored by old code if not read.  
- Never delete `nightKeys` or price snapshots on bookings.

## Post-migration verification

- Count active blocks per booking equals `len(nightKeys)`  
- No duplicate active block per room+date  
- Sample public availability matches pre-migration for fixed fixture data  
- Admin login and room CRUD smoke tests  