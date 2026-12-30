# Inventory readiness

The readiness screen reports 14 checks and never exposes a production activation button. `productionActivationReady` remains false.

## Checks

1. Physical room configuration
2. Unique room numbers
3. Valid room type relationships
4. Legacy inventory mapping
5. Owner mapping approval
6. Required index readiness
7. Legacy block reconciliation
8. Orphan bookings
9. Conflicting allocations
10. Entire villa configuration
11. Maintenance policy readiness
12. Production activation approval
13. Inventory V2 state
14. Production cutover state

States used: Ready, Needs setup, Needs review, Conflict, Disabled, Unverified, Not applicable.

Missing information is not treated as ready. In the isolated screenshot:

- Conflicting allocations: Unverified, because no inventory-night allocations existed
- Maintenance policy: Unverified
- Entire villa configuration: Needs setup, because the screenshot dataset had not saved a villa configuration
- Inventory V2 and production cutover: Disabled
- Production activation: Not ready

Legacy `roomBlocks` remain the booking authority.
