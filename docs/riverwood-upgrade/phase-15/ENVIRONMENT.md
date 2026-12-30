# Phase 15 isolated environments

All Phase 15 runs used in-memory MongoDB replica sets. Database names start with `riverwood_test_`. Isolated servers set `RIVERWOOD_REQUIRE_ISOLATED_DB=1`. `lib/mongodb.ts` refuses any other database name during isolated or E2E runtime.

Notification providers are fake when `NOTIFICATION_PROVIDER=fake` or the database name starts with `riverwood_test_`. Resend and WhatsApp keys are empty on isolated servers.

## Configuration A — legacy public booking

- Server: `scripts/start-isolated-phase15-server.mjs`
- Port: 3021
- Database: `riverwood_test_phase15_a_*`
- `INVENTORY_V2=false`
- `PUBLIC_BOOKING_V2=false`
- `PUBLIC_RATE_PLANS=false`
- Inventory authority: `roomBlocks`
- Journey: public homepage, rooms, legacy request-to-book

## Configuration B — admin operations, Inventory V2 off

- Database: `riverwood_test_phase15_b_*`
- `INVENTORY_V2=false`
- `PUBLIC_BOOKING_V2=false`
- `PUBLIC_RATE_PLANS=false`
- Isolated test auth enabled only because the database name starts with `riverwood_test_`
- Journey: admin login, rooms, rates, reservations, payments, notification retry, booking settings, manual booking

## Configuration C — isolated V2 shared inventory

- Database: `riverwood_test_phase15_c_*`
- `INVENTORY_V2=true`
- `PUBLIC_BOOKING_V2=false`
- `PUBLIC_RATE_PLANS=false`
- Approved synthetic mapping for QA-01 and QA-02
- Entire-villa configuration includes both units
- Inventory authority: `inventoryNights`
- Journey: mapping, physical rooms, villa, live V2 calendar, reservation timeline

## Configuration D — gated public V2 booking

- Database: `riverwood_test_phase15_d_*`
- `INVENTORY_V2=false`
- `PUBLIC_BOOKING_V2=true`
- `PUBLIC_RATE_PLANS=false`
- Matches the Phase 13 isolated public booking gate
- Journey: public quotes and request submission in isolation

Configurations were run separately. Data and conclusions were not combined across A, B, C and D.

## Other isolated suites

| Suite | Port | Database prefix |
| --- | --- | --- |
| Mocked Playwright | 3015 | `riverwood_test_mocked_e2e_*` |
| Publication | 3010 | isolated publication DB |
| Rates | 3011 | isolated rates DB |
| Dynamic pricing | 3012 | isolated dynamic DB |
| Calendar | 3013 | isolated calendar DB |
| Reservations | 3014 | isolated reservations DB |
| Manual booking | 3016 | isolated manual-booking DB |
| Reservation calendar | 3017 | isolated reservation-calendar DB |
| Booking settings | 3018 | isolated booking-settings DB |
| Public booking | 3019 | isolated public-booking DB |
| Payments | 3020 | isolated payments DB |
| Isolated build | none | `riverwood_test_phase15_build_*` |
| Migration rehearsal | none | `riverwood_test_inventory_phase15_migration_*` |

Production flags remain off. Phase 16 was not started.
