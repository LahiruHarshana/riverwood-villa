# Riverwood Villa — Phase 01 Master Blueprint

**Audience:** Implementation agents and architects in a fresh conversation.  
**Status:** Specification only — **do not implement until owner approves**.  
**Live site:** https://riverwoodvillaweligama.com/  
**Stack to retain:** Next.js 16, React 19, TypeScript, Tailwind 3.4, MongoDB native driver, Firebase Auth, Cloudinary, Resend, Meta WhatsApp, RHF, Zod, TanStack Table, Lucide, npm.

Phase 00 audit lives in `docs/riverwood-upgrade/` (parent). This blueprint **supersedes** Phase 00 architecture recommendations where they conflict with confirmed business requirements.

---

## 1. Confirmed business requirements (locked)

1. Individual rooms **and** entire villa — **shared physical inventory**  
2. Dynamic quantity via physical units (admin-configurable)  
3. Manual **and** automatic confirmation (default **manual**)  
4. Pay at Property + Bank Transfer only  
5. USD + LKR (manual FX, snapshots)  
6. Custom admin rate plans (not hard-coded)  
7. Multi-room reservations (multi type / multi unit)  
8. External bookings = **manual entry** (no channel sync)  
9. Preserve public marketing site; upgrade booking components  
10. Redesign admin into hospitality ops dashboard  

Details: `01_CONFIRMED_BUSINESS_REQUIREMENTS.md`

---

## 2. Final architecture (decision)

```
Public BookingSearch ─┐
Admin UI ─────────────┼─► Route handlers ─► lib/services/* ─► MongoDB
                      │         ▲
                      │   requireAdmin = verifyIdToken(__session)
                      └─ shared: stayDates, availability, allocation,
                         pricing, currency, reservations, settings
```

**Inventory authority:** new collection `inventoryNights` unique on `(unitId, dateKey)` where `active: true`.  
**Legacy** `roomBlocks` unique `(roomId, dateKey)` is **migration source**, then read-only — **cannot** support multi-unit while it remains the write authority.

**Room catalog:** extend existing `rooms` as RoomType (preserve `_id`, `slug`).  
**Physical rooms:** `roomUnits`; quantity = count of `in_service` units (never a divergent integer).  
**Villa:** `villaConfigurations.includedUnitIds` — atomic allocate all or fail.  
**Reservations:** extend `bookings` + new `reservationItems` + `payments` + `reservationEvents`.  
**Settings:** `bookingSettings` singleton seeded with legacy-compatible defaults.

---

## 3. Collections

### Retained

`rooms`, `bookings`, `roomBlocks` (legacy), `analytics`

### New

`roomUnits`, `villaConfigurations`, `inventoryNights`, `reservationItems`, `ratePlans`, `dailyRates`, `seasonalRates`, `restrictions`, `bookingSettings`, `payments`, `reservationEvents`, `roomAmenities`

Full schemas: `03_DATABASE_DESIGN.md`

---

## 4. Physical inventory & index migration

| Step | Action |
|------|--------|
| 1 | Create `roomUnits` via owner-approved mapping UI (no invented published numbers) |
| 2 | Create `inventoryNights` + unique partial `{ unitId: 1, dateKey: 1 }` active |
| 3 | Backfill from `roomBlocks` → mapped unitId |
| 4 | Dual-write; flip reads with `INVENTORY_V2` |
| 5 | Stop writing `roomBlocks`; keep data; drop old unique index only after soak + sign-off |

**Rollback limit:** After multi-unit bookings exist, flag-off is **not** a safe rollback to roomId uniqueness — use forward recovery / backup.

Details: `04_SHARED_INVENTORY_ENGINE.md`, `17_DATA_MIGRATION_STRATEGY.md`

---

## 5. Entire villa + multi-room

- Villa and rooms compete for same unit-nights.  
- Villa booking: transaction inserts nights for **every** included unit × nightKey.  
- Multi-room booking: transaction allocates all selected units for full stay (**contiguous** unit per line — no silent mid-stay room changes).  
- Concurrent villa vs room: unique index → one winner, one `INVENTORY_CONFLICT` 409.  

Details: `05_ENTIRE_VILLA_BOOKING_LOGIC.md`, `11_RESERVATION_MANAGEMENT.md`

---

## 6. Pricing & currency

- Precedence: admin override → daily → seasonal → plan → room base → occupancy extras → tax/service (default 0).  
- Plans are data; derivation DAG validated.  
- Money as **minor integers**; booking stores immutable snapshot + FX.  
- USD/LKR; missing FX → reject non-base quote.  

Details: `09_RATE_PLANS_AND_PRICING.md`, `14_PAYMENT_AND_CURRENCY.md`

---

## 7. Reservation state machine

Statuses: `pending`, `confirmed`, `declined`, `expired`, `cancelled`, `checked_in`, `checked_out`, `no_show`  
Legacy trio preserved. Payment status separate.  
Pending holds consume inventory (legacy); expiry via sweeper + `holdExpiresAt` — **not** TTL-only deletes.  
Modification: allocate new then release old in one transaction (or abort → original intact).

---

## 8. Admin IA (sidebar)

Dashboard · Reservations (+ add) · Reservation Calendar · Rooms & Units · Rates & Availability · Booking Settings  

Route map & redirects: `02_TARGET_SYSTEM_ARCHITECTURE.md`  
Design system (navy ops chrome): `08_ADMIN_UI_DESIGN_SYSTEM.md`  
Wizard: `07_ROOM_CREATION_WIZARD.md`  
Calendars: `10_AVAILABILITY_CALENDAR.md`, `12_RESERVATION_CALENDAR.md`

---

## 9. Public booking

Upgrade `BookingSearch` only; keep marketing design. Support adults/children, multi-room, villa, rate plans, payment method, pending vs confirmed result. Legacy single-room API body remains accepted.

`15_PUBLIC_BOOKING_INTEGRATION.md`

---

## 10. API surface

Extend existing routes; add admin resources for units, villa, rates, calendar, reservations, settings, payments, quotes, expire-holds cron. All admin: **verified** Firebase token.

`16_API_CONTRACTS.md`

---

## 11. Implementation sequence

02 Inventory foundation + auth + settings seed → 03 Admin shell → 04 Wizard → 05 Units/villa → 06 Amenities/media → 07 Pricing → 08 Availability calendar → 09 Reservations → 10 Manual booking → 11 Timeline calendar → 12 Settings UI → 13 Public booking → 14 Payments/notifications → 15 QA → 16 Production cutover  

`19_IMPLEMENTATION_ROADMAP.md`

---

## 12. Consistency checklist (Phase 01 review)

| Check | Result |
|-------|--------|
| Villa and individual cannot double-book same unit-night | Pass — shared `inventoryNights` |
| Multiple units per room type sellable | Pass — unique key is unitId+dateKey |
| Legacy roomId+dateKey unique conflict addressed | Pass — new collection + staged cutover |
| Modification cannot lose original allocation on failure | Pass — allocate-new-then-release / abort |
| Historical price snapshots | Pass — pricingSnapshot + minor units |
| Draft rooms not public | Pass — lifecycleStatus publish gate |
| Unconfirmed policies not silently adopted | Pass — settings defaults match legacy; times/tax unset |
| Public design protected | Pass — booking component scope only |
| No unrelated admin modules | Pass — ops domains only |
| Confirmed BRs represented | Pass |

---

## 13. Remaining owner decisions

Physical room map (before V2 activation), check-in/out times, real rates, tax/deposit/cancel/child rules, hold duration, FX process, villa+maintenance policy.  
`20_REMAINING_BUSINESS_DECISIONS.md`

---

## 14. Document index (`phase-01/`)

| File |
|------|
| `01_CONFIRMED_BUSINESS_REQUIREMENTS.md` |
| `02_TARGET_SYSTEM_ARCHITECTURE.md` |
| `03_DATABASE_DESIGN.md` |
| `04_SHARED_INVENTORY_ENGINE.md` (includes availability engine) |
| `05_ENTIRE_VILLA_BOOKING_LOGIC.md` |
| `06_ROOM_MANAGEMENT_SPECIFICATION.md` |
| `07_ROOM_CREATION_WIZARD.md` |
| `08_ADMIN_UI_DESIGN_SYSTEM.md` |
| `09_RATE_PLANS_AND_PRICING.md` |
| `10_AVAILABILITY_CALENDAR.md` |
| `11_RESERVATION_MANAGEMENT.md` |
| `12_RESERVATION_CALENDAR.md` |
| `13_BOOKING_SETTINGS_AND_POLICIES.md` |
| `14_PAYMENT_AND_CURRENCY.md` |
| `15_PUBLIC_BOOKING_INTEGRATION.md` |
| `16_API_CONTRACTS.md` |
| `17_DATA_MIGRATION_STRATEGY.md` |
| `18_ACCEPTANCE_TEST_MATRIX.md` |
| `19_IMPLEMENTATION_ROADMAP.md` |
| `20_REMAINING_BUSINESS_DECISIONS.md` |
| `PHASE_01_MASTER_BLUEPRINT.md` (this file) |

---

## 15. Technical risks & mitigations

| Risk | Mitigation |
|------|------------|
| Dual inventory authorities during migration | Single allocate service; feature flag; stop dual-write ASAP |
| Unsafe rollback after multi-unit | Document forward-only; backups before cutover |
| Admin auth gap | verifyIdToken in Phase 02 before new APIs |
| Seed ≠ production rooms | Human mapping console; no auto room numbers |
| Float money errors | Integer minor units |
| Oversell via rooms-to-sell | Cap ≤ physical available |
| Pending holds forever | Configurable expiry sweeper (opt-in) |
| Public regression | Scope BookingSearch; visual QA Phase 15 |

---

**STOP.** Do not start Phase 02 until the project owner approves this blueprint.