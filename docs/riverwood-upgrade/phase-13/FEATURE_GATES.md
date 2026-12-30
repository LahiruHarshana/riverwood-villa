# Phase 13 feature gates

| Gate | Default | Effect when off | Effect when on in isolated tests |
| --- | --- | --- | --- |
| `PUBLIC_BOOKING_V2` | false | Guest search and `POST /api/bookings` stay on the legacy request-to-book path | BookingSearch shows adults/children, quotes, breakdown and honest unavailable products |
| `INVENTORY_V2` | false | Availability and writes use `roomBlocks` only | Availability and writes use `inventoryNights` only |
| `PUBLIC_RATE_PLANS` | false | Active admin rate plans are not sold | A plan still needs `publicBookingEnabled` and active lifecycle |
| `activation.publicRatePlansActivated` | forced false on settings read | Saving or activating an admin plan does not sell it | Isolated tests still keep sales off unless both env and document flags are set |
| Automatic confirmation | off | Public creates stay pending | Still off in this phase |

Settings save cannot turn public booking policy, automatic confirmation or public rate-plan sales on. Production must keep Inventory V2 and public rate-plan sales disabled.
