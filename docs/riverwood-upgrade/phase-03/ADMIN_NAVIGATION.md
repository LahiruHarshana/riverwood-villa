# Admin Navigation

Configuration: `lib/admin/navigation.ts`

## Active (Phase 03)

**Main**

- Dashboard → `/admin`
- Reservations → children:
  - All → `/admin/bookings`
  - Pending → `?status=pending`
  - Confirmed → `?status=confirmed`
  - Cancelled → `?status=cancelled`
  - Arrivals → `?view=arrivals_today`
  - Departures → `?view=departures_today`

**Inventory**

- Room Types → `/admin/rooms`
- Add Room Type → `/admin/rooms/new`

**Utilities**

- View Website (external `/`)
- Sign out

## Hidden (future phases)

Add Reservation, Reservation Calendar, Physical Rooms, Rates & Availability, Booking Settings subtrees — `availability: "hidden"` in config.