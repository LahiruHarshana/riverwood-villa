# Inventory mapping workflow

Administrators can review a legacy listing, inspect booking and legacy block counts, select physical units, save a proposed mapping, run dry-run validation, inspect conflicts, and explicitly approve an eligible mapping.

## Isolated workflow verified

1. Deluxe Double Room proposed A01 and saved a draft mapping.
2. Approval recorded `isolated-test-admin` and an approval timestamp.
3. A synthetic isolated conflict was introduced by proposing the same A01 unit on Other Mapping Room.
4. Conflict details named the unit and the other listing. Approval of that conflicting proposal was not performed.

No real business mappings were approved. No production data was migrated or backfilled.

## Rules

- Version checking rejects stale mapping writes.
- Approval is never automatic.
- Ambiguous historical allocations are not inferred.
- Approval is invalidated when later room publication changes listing configuration.
- Units proposed on a listing that does not own them are treated as conflicts.

Screenshot `18-inventory-mapping-proposal.png`, `19-mapping-conflict-details.png`, and `20-isolated-mapping-approval.png` show the isolated proposal, conflict, and approval states.
