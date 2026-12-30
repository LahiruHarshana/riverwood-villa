# Section 17 — Implementation Roadmap

Phased, incremental delivery. **No dates** — complexity relative only.

## Phase 1 — Correctness, auth, and observability (P0)

**Objective:** Secure admin, extract shared stay/inventory logic without changing guest outcomes.

| Area | Scope |
|------|--------|
| Auth | `verifyIdToken` on all `/api/admin/*` and middleware hardening |
| Services | `lib/stay-dates.ts`, `lib/inventory/` mirroring existing algorithms |
| Safety | Prevent room DELETE when active bookings exist (or soft-delete) |
| Admin | Expose `paymentMethod`, `paymentStatus`, `nightKeys` on booking detail |
| Tests | Unit tests for night enumeration, 409 overlap |

**Affected files:** `app/api/admin/**`, `middleware.ts`, new `lib/services/*`  
**DB:** Optional `rooms.deletedAt`  
**Rollback:** Revert auth middleware; services are internal  

**Acceptance:** Public booking E2E unchanged; invalid admin cookie rejected; concurrent double-book still 409.

---

## Phase 2 — Operations calendar and blocking (P1)

**Objective:** Extranet-style visibility.

| Area | Scope |
|------|--------|
| Admin UI | Reservation calendar (read-only → drag later) |
| Blocks | API + UI for `roomBlocks` type `maintenance` / `owner` |
| Dashboard | Today arrivals / departures filters |

**New modules:** `app/admin/calendar`, `app/api/admin/blocks`  
**DB:** Extend block `type` enum in validation  
**Public:** No change initially  

---

## Phase 3 — Physical units and assignment (P1)

**Objective:** Map villa reality.

| Area | Scope |
|------|--------|
| Data | `roomUnits` collection, 1:1 migration from `rooms` |
| Admin | Units CRUD under room type |
| Booking | Optional `assignedUnitId` on confirm |

**Compatibility:** `roomId` remains type id for public APIs  

---

## Phase 4 — Rate plans and daily pricing (P1–P2)

**Objective:** Calendar pricing with fallback to `pricePerNight`.

| Area | Scope |
|------|--------|
| Data | `dailyRates`, optional `ratePlans` |
| Admin | Rate grid, bulk update |
| Pricing svc | Server authority; snapshot on booking |

**Public:** Show correct totals from daily rates in `/api/availability`  

---

## Phase 5 — Reservations pro (P1)

**Objective:** Manual booking, edits, guest record.

| Area | Scope |
|------|--------|
| Admin | Create booking, modify dates (reblock), notes |
| Guest | `guests` collection |
| Notifications | Email on confirm/cancel (Resend) |

**Risk:** Date changes must be transactional like create  

---

## Phase 6 — Payments and reporting (P2)

**Objective:** Deposits, balances, exports.

| Area | Scope |
|------|--------|
| Data | `payments` |
| Reports | Occupancy, revenue CSV |

---

## Phase 7 — Channels and policies (P3)

**Objective:** External source, restrictions, feature flags for instant book.

---

## Cross-cutting

| Topic | Approach |
|-------|----------|
| Public website | Preserve marketing pages; booking UX evolves behind flags |
| Documentation | Update README: MongoDB not Firestore for data |
| CI | Restore Playwright config to repo; smoke tests |
| Monitoring | Log booking 409 rate, notification failures |

## Recommended first phase

**Phase 1** — lowest risk, highest leverage for upgrade foundation and security.

## Testing requirements per phase

- Phase 1+: inventory unit tests  
- Phase 2+: integration tests with test MongoDB  
- Phase 4+: pricing fixtures  
- Each phase: regression on `GET /api/availability` golden cases  

## Files likely touched (cumulative)

- `lib/mongodb.ts` (indexes)  
- `app/api/bookings/route.ts`, `availability/route.ts` (thin handlers)  
- `components/admin/*`, new calendar components  
- `lib/firestore/*` (types extended)  