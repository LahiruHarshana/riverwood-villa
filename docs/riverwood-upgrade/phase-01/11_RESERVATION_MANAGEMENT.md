# Phase 01 — Reservation Management

## Aggregate model

One **booking** (reservation) with:

- Human `reference` (e.g. `RW-1001`)  
- Primary guest  
- Mode: `rooms` | `entire_villa`  
- Multiple **reservationItems** (types × qty)  
- Unit assignments  
- Pricing snapshot  
- Payment ledger  
- Event timeline  

Legacy bookings: synthetic single item from `roomId` / `roomName`.

## Status machine (reservation ≠ payment)

```mermaid
stateDiagram-v2
  [*] --> pending: create (manual mode)
  [*] --> confirmed: create (auto mode)
  pending --> confirmed: confirm
  pending --> declined: decline
  pending --> expired: hold expiry job
  pending --> cancelled: cancel
  confirmed --> cancelled: cancel
  confirmed --> checked_in: check-in
  confirmed --> no_show: mark no-show
  checked_in --> checked_out: check-out
  declined --> [*]
  expired --> [*]
  cancelled --> [*]
  checked_out --> [*]
  no_show --> [*]
```

**Legacy mapping:** existing `pending|confirmed|cancelled` unchanged. New statuses additive.

### Inventory effects

| Status | Inventory |
|--------|-----------|
| pending (holds on) | Unit nights active |
| confirmed | Unit nights active |
| declined / expired / cancelled | Release |
| checked_in / checked_out | Keep historical nights (or mark completed; still active for past dates reporting) |
| no_show | Release remaining future nights per policy (default: release unused nights) |

Payment status independent: unpaid → partially_paid → paid → refunded paths.

## List UI

Columns: reference, guest, contact, source, rooms summary, in/out, nights, guests, total, currency, payment status, reservation status, created.  
Filters: status, source, date range, room type. Search: name, email, phone, reference, external ref. Pagination.

## Detail UI

Sections: summary, guest, items + assignments, nightly breakdown, payments + balance, source, requests, notes, timeline, communications (email/WhatsApp).

## Actions

Confirm, Decline, Modify dates/rooms, Assign units, Cancel, Check-in/out, No-show, Record payment, Print, Email, WhatsApp.

### Modification safety

```
begin transaction
  snapshot current allocation
  validate new quote + availability
  release old inventoryNights for booking
  allocate new nights
  on failure: re-allocate snapshot (or abort before release using two-phase: reserve new then release old)
commit
write reservationEvent
```

**Preferred:** allocate **new** nights first under temporary hold, then release old in same transaction — if new conflicts, abort with original intact.

## Multi-room rules

- Atomic allocate all unit-nights for all items  
- No duplicate unit assignment across items  
- Capacity per item: adults/children/infants ≤ type limits  
- Guest distribution validated before confirm  
- Partial cancel: optional later; v1 cancel whole reservation or whole item if inventory releasable  

## Manual reservation wizard

Steps: source → dates → search availability → select rooms/villa → guests → rate plans → guest info → price review → payment details → confirm.  
Sources: Direct Website, Booking.com, Airbnb, Agoda, Expedia, WhatsApp, Telephone, Walk-in, Travel Agent, Other.  
External reference uniqueness: warn on duplicate; allow override with reason.  
Price override: permissioned admin + required reason + event log.  
Uses **same** availability engine as public.