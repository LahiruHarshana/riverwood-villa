# Section 12 — Booking.com-Inspired Gap Analysis

Reference: hospitality **operational workflows** (extranet-style inventory, rates, reservations)—not literal feature parity.

| Feature | Current implementation | Evidence | Status | Required enhancement | Priority | Complexity | Dependencies |
|---------|------------------------|----------|--------|----------------------|----------|------------|--------------|
| A. Room type management | Single `rooms` collection = one listing | `lib/public-rooms.ts` | Partially Implemented | Formal room types vs units | P1 | Medium | Data model |
| B. Physical room management | Not present | — | Missing | RoomUnit + numbers | P1 | High | Owner input |
| C. Room creation wizard | Single form page | `RoomForm.tsx` | Partially Implemented | Multi-step wizard | P3 | Medium | — |
| D. Facilities / amenities | String tags | `RoomForm` | Partially Implemented | Structured amenity catalog | P2 | Medium | — |
| E. Bed configuration | `bedrooms` count only | room schema | Partially Implemented | Bed types/qty | P2 | Medium | — |
| F. Adult / child capacity | `maxGuests` only | room schema | Partially Implemented | Age-based limits | P2 | Medium | Policy |
| G. Photo management | Cloudinary array | `ImageUploader` | Partially Implemented | Reorder, alt, categories | P2 | Low | — |
| H. Rate plan management | Single nightly rate | `pricePerNight` | Missing | RatePlan entity | P1 | High | — |
| I. Daily rates calendar | Not present | — | Missing | Calendar UI + daily overrides | P1 | High | Rates engine |
| J. Seasonal pricing | Not present | — | Missing | Season rules | P2 | High | Rate plans |
| K. Bulk pricing updates | Not present | — | Missing | Bulk tools | P3 | Medium | I/J |
| L. Stay restrictions | Max 30 nights only | `MAX_STAY_NIGHTS` | Partially Implemented | Min stay, CTA, CTD, stop-sell | P1 | Medium | Calendar |
| M. Reservation calendar | Dashboard list only | `app/admin/page.tsx` | Missing | Full calendar | P1 | High | — |
| N. Reservation management | List + detail status | admin bookings | Partially Implemented | Edit, notes, timeline | P1 | Medium | — |
| O. Manual reservation | Not present | — | Missing | Admin create booking | P1 | Medium | Inventory svc |
| P. Room assignment | Not present | — | Missing | Assign unit at confirm | P1 | High | RoomUnit |
| Q. Guest management | Fields on booking | `bookings` | Partially Implemented | Guest profile, repeat stays | P2 | Medium | — |
| R. Check-in / check-out | Not present | — | Missing | Ops status + dates | P2 | High | — |
| S. Payment tracking | `paymentStatus` stored, no UI | `bookings/route.ts` | Partially Implemented | Deposits, balance, methods | P1 | Medium | Policy |
| T. Cancellation management | Cancel releases blocks | PATCH cancelled | Partially Implemented | Policies, fees, emails | P2 | Medium | — |
| U. Maintenance / blocking | `roomBlocks` schema only | `mongodb.ts` | Partially Implemented | Admin block UI + types | P1 | Medium | — |
| V. External channel tracking | `source: website` only | booking create | Partially Implemented | Channel field + reporting | P2 | Low | — |
| W. Occupancy / revenue reports | Dashboard MTD sum | `app/admin/page.tsx` | Partially Implemented | Reports, ADR, occupancy | P2 | Medium | — |
| X. Property policies | Marketing copy only | public pages | Partially Implemented | Structured policies | P3 | Low | — |
| Y. Audit history | `updatedAt` only | — | Missing | Audit log | P2 | Medium | — |
| Z. Public booking flow | Request + availability | `BookingSearch` | Partially Implemented | Instant book option?, multi-room | P2 | High | Business rules |

### P0 items (correctness / preservation)

| Item | Status | Notes |
|------|--------|-------|
| Preserve historical bookings | Requires Refactoring | Migration must keep snapshots |
| Prevent double booking | Partially Implemented | Transaction + unique index |
| Admin API auth | Requires Refactoring | Verify JWT |
| Pending hold policy | Requires Refactoring | Business + optional TTL |
| Room delete safety | Missing | Guard or soft-delete |