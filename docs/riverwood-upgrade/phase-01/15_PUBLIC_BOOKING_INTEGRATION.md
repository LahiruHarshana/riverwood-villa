# Phase 01 — Public Booking Integration

## Preserve

Homepage, navigation, hero animations, marketing layouts, visual identity, `/rooms/[slug]` URLs, SEO/JsonLd patterns, gallery imagery. **Do not** restyle marketing CSS themes.

## Upgrade: `BookingSearch` (+ related)

### Workflow

1. Dates  
2. Adults / children (infants optional)  
3. Number of rooms  
4. Mode: individual rooms **or** entire villa (if enabled)  
5. Available room types / villa  
6. Compare rate plans  
7. Select quantities  
8. Reservation summary  
9. Guest information  
10. Payment method  
11. Total review  
12. Submit  
13. Result: pending or confirmed per settings  

### Deep links

Keep `checkIn`, `checkOut`, `guests`, `room` slug. Extend additively: `adults`, `children`, `rooms`, `mode=villa`, `ratePlan`.

### API compatibility

| Endpoint | Compat |
|----------|--------|
| `GET /api/availability` | Additive fields; still supports single-room response shape |
| `POST /api/bookings` | Accept legacy single `roomId` **or** `items[]` / `bookingMode` |
| Room detail CTA | Continues to `/#book` with query params |

### States

Loading skeletons; empty “no availability”; validation errors; **price change** if quote expires → re-quote before submit; conflict 409 → refresh availability.

### Adults/children

Validated against type capacity; until child policy configured, children count toward maxGuests like adults (legacy-safe).