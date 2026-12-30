# Phase 10 inventory creation safety

Manual create revalidates stay length, calendar restrictions and availability on the server before any write. Preview does not hold inventory.

## Inventory authority

| Mode | Allocation writes | Rejected creates |
| --- | --- | --- |
| Inventory V2 disabled | `roomBlocks` for one room | Quantity greater than 1, multiple room types, entire villa |
| Inventory V2 enabled in an isolated process | `inventoryNights` only | Overlapping unit nights or villa occupancy |

Create never writes both `roomBlocks` and `inventoryNights` for the same reservation.

## Transaction

Create runs in one MongoDB transaction:

1. Replay an existing idempotency key when the request hash matches.
2. Re-evaluate availability and restrictions.
3. Insert the booking, reservation items, night allocations, `created` event and idempotency key.
4. Abort the whole transaction on conflict or allocation failure.

A 409 conflict leaves existing reservations and their allocations unchanged. A forced allocation failure after the booking insert rolls back the booking, items, events, allocations and idempotency key.

## Price decision

Create requires an explicit `priceDecision`:

- `use_quoted_price`
- `record_staff_adjustment`

A staff adjustment requires a non-negative total and a reason. The actor UID is stored with the adjustment. The quoted total remains on the snapshot.

## Notifications

`notifyManualBookingCreated` runs after the transaction and currently records that delivery was not attempted. Reservation creation does not send email or WhatsApp. Staff can still use the existing WhatsApp composer on the detail page.

## Public booking

`POST /api/bookings` remains on legacy room pricing and `roomBlocks`. Phase 10 did not activate public rate plans or Inventory V2.
