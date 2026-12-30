# Phase 04B visual corrections

- **Wizard sidebar:** single numeric badge per step; completed steps show check icon in badge (no duplicate list numbering).
- **Wizard footer:** consolidated sticky footer styles; main step card `scroll-margin-bottom` so fields are not hidden.
- **Wizard summary:** distinguishes new draft, saved draft, published room, legacy mapping message (no misleading zero-inventory text).
- **Dashboard mobile:** operations and recent reservations use `admin-booking-mobile-card` layouts.
- **Booking references:** shared `reservationReference` / `reservationReferenceLabel`; removed `slice(-8)` truncation that produced `NDING-01`-style labels.
- **Tablet sidebar:** auto-collapse between 768px–1023px for more content width.
- **Reservations table:** compact dates; sticky actions column on wide recent table.