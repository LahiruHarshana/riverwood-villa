# Phase 01 — Implementation Roadmap (Phases 02–16)

Corrected dependency order: **settings + auth + inventory foundation before calendars and public multi-room**.

| Phase | Objective | Scope | Depends on | DB | APIs | UI | Must not change |
|-------|-----------|-------|------------|-----|------|-----|-----------------|
| **02** Database & shared inventory | Auth verify; stayDates; inventoryNights; dual-write path; settings seed | `lib/mongodb.ts`, new `lib/services/*`, `lib/auth/require-admin.ts` | — | New collections + indexes; no drop legacy unique yet | Thin wrappers; harden admin auth | None / flag off | Public UX, marketing |
| **03** Admin UI redesign | Ops shell, nav IA, design tokens | `AdminShell`, `Sidebar`, `admin.css` | 02 auth | — | — | New chrome; redirects bookings→reservations stubs | Public theme |
| **04** Room creation wizard | 8-step wizard draft/publish | Replace RoomForm flows | 02–03 | rooms extensions | admin rooms | Wizard pages | Live published content unless editing |
| **05** Physical rooms & villa | Units CRUD; villa config; quantity=units | roomUnits, villaConfigurations | 04 | Units/villa | unit/villa APIs | Units + villa screens | Auto room numbers publish |
| **06** Amenities, beds, photos | Catalog; bed model; media metadata | amenities, media[] | 04 | roomAmenities | amenities APIs | Steps 2–5 polish | Cloudinary mass delete |
| **07** Rate plans & pricing | Plans + quote service + snapshots | ratePlans, pricing svc | 02 | rate collections | quotes, rate-plans | Rate admin | Historical booking prices |
| **08** Rates & availability calendar | Grid + bulk + restrictions | dailyRates, restrictions | 05–07 | restrictions/daily | availability-grid | `/admin/availability` | Oversell physical capacity |
| **09** Reservation management | List/detail state machine | bookings extend, items, events | 02,07 | items, events | reservations APIs | Reservations UI | Break legacy bookings |
| **10** Manual reservations & assignment | Admin create + assign | Same engine | 05,08,09 | — | POST reservations, assign | Wizard | Bypass availability |
| **11** Interactive reservation calendar | Timeline | calendar API | 05,09,10 | — | calendar | `/admin/calendar` | Client-only moves |
| **12** Booking settings UI | Full settings page | bookingSettings | 02 seed | settings | settings API | `/admin/settings/booking` | Silent policy invention |
| **13** Public booking integration | Multi-room, villa, plans | BookingSearch | 05,07,08,09,12 | — | availability/bookings v2 | BookingSearch only | Marketing layouts/SEO structure |
| **14** Payments & notifications | Ledger; Resend/WhatsApp events | payments | 09,12 | payments | payment APIs | Payment UI | Card gateways |
| **15** Independent review & QA | Full matrix | tests | 02–14 | staging DB | — | — | Production writes |
| **16** Production readiness | Migration cutover, flags, monitoring | runbooks | 15 | cutover | — | Migration console | Skip backup |

## Foundational before final screens

- `bookingSettings` document seeded in **02** even if UI lands in **12**.  
- `requireAdmin` verify in **02** for all new privileged routes.  
- Availability/allocation services in **02**; calendars only consume them later.

## Avoid duplicate work

Pricing only in 07; inventory only in 02/05; reservation mutations only in 09–10; public booking only in 13.

## Per-phase acceptance (summary)

Each phase: unit/integration tests for its domain; no regression on existing single-room pending booking until 13; feature flags default off in production until 16.