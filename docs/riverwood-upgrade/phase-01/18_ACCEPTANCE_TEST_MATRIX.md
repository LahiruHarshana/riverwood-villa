# Phase 01 — Acceptance Test Matrix

| ID | Scenario | Type | Pass criteria |
|----|----------|------|---------------|
| T01 | Wizard draft save minimal fields | E2E | Draft saved; not public |
| T02 | Publish blocked if no units | Integration | 422 PUBLISH_INCOMPLETE |
| T03 | Publish with unit + price | E2E | Appears on `/api/rooms` |
| T04 | Create 3 units under type | Integration | Derived qty=3; same night 3 bookings possible |
| T05 | Reduce units with future booking | Integration | Blocked with conflict list |
| T06 | Villa available when all free | Unit/Int | available=true |
| T07 | Villa blocked if one unit sold | Integration | available=false |
| T08 | Individual + villa concurrent | Integration | One 201 one 409 |
| T09 | Same-day turnover | Unit | Night keys exclude checkout |
| T10 | Multi-room multi-type atomic | Integration | All nights or none |
| T11 | Maintenance block | Integration | Unit unsellable; others OK |
| T12 | Manual confirm pending hold | E2E | Status pending; nights held |
| T13 | Auto confirm | Integration | Status confirmed |
| T14 | Pending expiry sweeper | Integration | expired + nights released + event |
| T15 | Cancel releases inventory | Integration | Second guest can book |
| T16 | Modify dates conflict rollback | Integration | Original nights intact |
| T17 | Reassign unit | Integration | Old free; new held |
| T18 | Rate plan derived pricing | Unit | Deterministic total |
| T19 | Seasonal + daily override order | Unit | Precedence respected |
| T20 | USD/LKR quote + snapshot | Integration | Historical unchanged after FX edit |
| T21 | Bank transfer ≠ paid | E2E | paymentStatus unpaid |
| T22 | Record partial payment | Integration | partially_paid |
| T23 | Public marketing pages unchanged | Manual/E2E | Visual regression home/gallery |
| T24 | Admin API without valid token | Integration | 401 |
| T25 | Legacy booking still loads | Integration | Detail works schema v1 |
| T26 | Migration dry-run report | Migration | Counts match |
| T27 | Contiguous stay (no mid-stay room change) | Unit | freeUnits require full span |
| T28 | Idempotent booking POST | Integration | Same key → same bookingId |
| T29 | Stop-sell / CTA / CTD | Integration | Filtered correctly |
| T30 | Duplicate roomNumber rejected | Integration | 409/400 |

**Isolation:** All automated tests use dedicated MongoDB database and synthetic fixtures. **No production execution in Phase 01.**

## Mapping

- **Unit:** stayDates, pricing precedence, money rounding  
- **Integration:** allocate transactions, APIs  
- **E2E:** Playwright against staging  
- **Migration:** reconciliation scripts dry-run  
- **Manual:** owner UX acceptance, design review