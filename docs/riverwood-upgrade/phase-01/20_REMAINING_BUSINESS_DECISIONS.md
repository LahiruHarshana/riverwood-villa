# Phase 01 — Remaining Business Decisions

**Do not re-confirm** the 10 already-approved requirements in `01_CONFIRMED_BUSINESS_REQUIREMENTS.md`.

| Decision | Why it matters | Classification | Configurable default until decided |
|----------|----------------|----------------|--------------------------------------|
| Actual physical room map (how many real rooms; mapping to types) | Units + villa inclusion | **Required before production activation** of inventory V2 | Migration console; draft TBD units unpublished |
| Exact check-in / check-out times | Ops UI, guest comms | Required before production activation | Unset; not silently 14:00/11:00 in engine |
| Actual rate values / seasons | Pricing | Required before activation of rate calendar selling | Base = current `pricePerNight` |
| Tax % and service charges | Totals | Required before activation if legally needed | **0** (matches today) |
| Deposit % / bank instructions text | Payments | Required before activation of deposit workflows | depositEnabled false |
| Cancellation policy tiers | Cancel UX / refunds | Required before activation | Free-text / unset enforcement |
| Child age thresholds | Occupancy pricing | Required before child pricing | Children count as guests toward maxGuests |
| Pending hold duration | Expiry job | Required before enabling auto-expire | `null` = no expiry (legacy) |
| Exchange rate source / who updates | USD/LKR | Required before non-base public quotes | Manual admin rates; block quote if missing |
| Maintenance handling when villa requested | Ops edge cases | Required before villa public launch | Villa unavailable if any included unit blocked |
| Whether new units auto-join villa | Config changes | Required before implementation of villa edit UX | **Default: do not auto-include** |
| Human booking reference format | Ops | Optional / before activation | `RW-{seq}` proposed |
| Staff RBAC roles | Security | Optional future | All verified admins = full access |
| Split-stay (change rooms mid-stay) | Inventory | Optional future | **Not supported** |

## What does **not** block architecture

Architecture and Phase 02 foundation can proceed with settings placeholders. **Physical mapping** blocks only **production cutover** of multi-unit inventory, not design.