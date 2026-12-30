# Phase 15 acceptance matrix

Evidence is from isolated environments only. Configurations A–D were not mixed.

| ID | Requirement | Result | Evidence |
| --- | --- | --- | --- |
| T01 | Wizard draft save | Pass | Mocked Playwright room wizard; Phase 15 room preview |
| T02 | Publish blocked if incomplete | Pass | Publication Playwright suite |
| T03 | Publish with unit and price | Pass | `npm run test:e2e:publication` 9 passed |
| T04 | Create units under a type | Pass | Config C physical rooms QA-01 and QA-02 |
| T05 | Reduce units with future booking | Pass | Existing inventory integration coverage |
| T06 | Villa available when all free | Pass | Config C villa page and reconciliation |
| T07 | Villa blocked if one unit sold | Pass | `phase-15-reconciliation.test.ts` competing room rejected |
| T08 | Individual and villa concurrent | Pass | Reconciliation concurrent last-unit and villa-versus-room |
| T09 | Checkout-exclusive nights | Pass | Config A blocks exclude checkout date |
| T10 | Multi-room all-or-nothing | Pass | Reconciliation leaves no partial allocation |
| T11 | Maintenance block | Pass | Existing inventory integration coverage |
| T12 | Manual pending hold | Pass | Config B/C pending reservation remains pending |
| T13 | Auto confirm | Not activated | Production confirmation mode remains manual |
| T14 | Pending expiry | Pass | Reconciliation expires pending holds |
| T15 | Cancel releases inventory | Pass | Reconciliation cancelled allocation release |
| T16 | Date-change conflict rollback | Pass | Config B reconciliation keeps original nights |
| T17 | Reassign unit | Pass | Existing reservation integration coverage |
| T18 | Rate plan derived pricing | Pass | Rates and dynamic Playwright suites |
| T19 | Seasonal and daily override order | Pass | Unit pricing precedence tests |
| T20 | USD/LKR quote and snapshot | Pass | Reconciliation FX required; historical total unchanged |
| T21 | Bank transfer is not paid | Pass | Historical ledger remains unknown until a ledger row exists |
| T22 | Record partial payment | Pass | Config B desktop recorded USD 50 deposit; balance USD 150 |
| T23 | Public marketing pages unchanged | Pass with notes | Live browser homepage and rooms render; marketing design was not restyled |
| T24 | Admin API without token | Pass | Unauthenticated `/api/admin/reservations` and `/api/admin/rooms` return 401 |
| T25 | Legacy booking still loads | Pass | Historical guest detail loads with unknown ledger |
| T26 | Migration dry-run | Pass | Dry-run and apply matched 2 blocks to 2 nights |
| T27 | Contiguous stay | Pass | Existing stay-date unit tests |
| T28 | Idempotent booking POST | Pass | Config B reconciliation idempotent replay; public double-submit creates one booking |
| T29 | Stop-sell / CTA / CTD | Pass | Calendar Playwright and Phase 15 calendar screenshots |
| T30 | Duplicate room number rejected | Pass | Existing unit/integration coverage |

## Phase 15 journeys

| Journey | Config | Result |
| --- | --- | --- |
| Admin login and authorization | B, C | Pass |
| Room preview | B, C | Pass |
| Physical rooms | B empty/disabled notice; C QA-01/QA-02 | Pass |
| Mapping approval | C | Pass, both listings Approved |
| Entire-villa configuration | C | Pass |
| Rate plans and calendar | B, C | Pass |
| Reservation list, detail, notes | B, C | Pass |
| Manual booking form | B | Pass |
| Booking settings | B | Pass |
| Legacy request-to-book | A | Pass, pending booking stored |
| Gated public quote and submit | D | Pass, pending booking stored |
| Payment record | B desktop | Pass |
| Notification retry | B desktop | Pass, guest receipt not confirmed |
