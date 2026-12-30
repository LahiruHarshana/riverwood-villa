# Riverwood Villa Weligama — Phase 00 Executive Summary

**Project:** Riverwood Villa Weligama (`riverwood-villa`)  
**Live site:** https://riverwoodvillaweligama.com/  
**Audit date:** 2026-12-22  
**Phase:** 00 — Read-only system audit (no implementation)

## Purpose

The client requested a major upgrade to room and reservation management, inspired by operational patterns similar to Booking.com Extranet (inventory, rates, availability, reservations). This document summarizes findings from a full repository audit before any implementation.

## Verified technology stack

| Layer | Technology | Evidence |
|--------|------------|----------|
| Framework | Next.js 16 (App Router) | `package.json`, `app/` |
| UI | React 19, TypeScript 5.7 | `package.json` |
| Styling | Tailwind CSS 3.4, custom CSS | `tailwind.config.ts`, `app/globals.css`, `app/admin/admin.css` |
| Forms / validation | react-hook-form, Zod 4 | `components/admin/RoomForm.tsx`, API routes |
| Tables | @tanstack/react-table | `components/admin/BookingTable.tsx` |
| Primary database | **MongoDB** (native driver) | `lib/mongodb.ts`, all booking/room APIs |
| Auth | Firebase Authentication (client) + HTTP-only `__session` cookie | `app/admin/login/page.tsx`, `app/api/auth/session/route.ts` |
| Media | Cloudinary (`next-cloudinary`) | `components/admin/ImageUploader.tsx` |
| Email | Resend API | `app/api/bookings/route.ts` |
| Messaging | Meta WhatsApp Graph API (booking create); CallMeBot (legacy `/api/notify-booking`) | `app/api/bookings/route.ts`, `lib/callmebot.ts` |
| Package manager | npm | `package-lock.json` |

**Note:** README and `lib/firestore/*` naming suggest an earlier Firebase Firestore design. **Verified:** business data (rooms, bookings, blocks, analytics) is stored in MongoDB. Firebase Admin Firestore (`getAdminDb` in `lib/firebase-admin.ts`) is initialized for auth only; it is **not** used for room/booking persistence in current API code.

## Current product model (high level)

- Each MongoDB `rooms` document is a **single sellable listing** (room type / category), not a physical room unit with quantity.
- **Inventory** is enforced per listing via `roomBlocks` documents (one row per `roomId` + `dateKey` night), with a unique partial index when `active: true`.
- Public flow is **booking request**, not instant confirmation: submissions create `bookings` with `status: "pending"` and hold nights via `roomBlocks` until admin confirms or cancels.
- **Pricing** is flat `pricePerNight` on the room document; server recomputes `subtotal` / `total` at booking time (`taxes` hard-coded to 0).

## Admin surface (today)

| Module | Route | Function |
|--------|-------|----------|
| Dashboard | `/admin` | Metrics, recent bookings, upcoming check-ins |
| Rooms | `/admin/rooms`, `/new`, `/[id]/edit` | CRUD, Cloudinary images, amenities |
| Bookings | `/admin/bookings`, `/[id]` | List, filter, confirm/cancel, WhatsApp composer |
| Login | `/admin/login` | Firebase email/password |

No calendar, rate plans, room blocking UI, manual booking creation, guest CRM, payments UI, or reports beyond dashboard aggregates.

## Top gaps vs. Booking.com-inspired target

1. No **physical room units**, room numbers, or multi-quantity inventory per type  
2. No **rate plans**, seasonal/daily rates, or restrictions (min stay, CTA/CTD)  
3. No **reservation calendar** or operational check-in/check-out  
4. No **admin maintenance blocks** (schema supports `roomBlocks` but no UI/API besides bookings)  
5. **Authorization weakness:** admin APIs check cookie presence, not Firebase token verification  
6. **Data integrity:** deleting a room does not guard historical bookings; no soft-delete  

## Top data consistency concerns

1. **Pending requests consume inventory** immediately (by design in `app/api/bookings/route.ts`); no expiry or automatic release  
2. **Availability search** (`/api/availability`) relies on `roomBlocks`, not a direct booking overlap query — consistent if all holds are mirrored into blocks (verified for website flow)  
3. **UTC date keys** for nights — acceptable if business accepts calendar-date semantics in UTC  
4. Unique index on active blocks reduces double-booking race risk; transactions used on create (verified in source)  

## Recommended first implementation phase (P0/P1)

**Phase 1 — Foundations (recommended start):**

- Harden **admin auth** (verify `__session` JWT on every admin API)  
- Introduce **domain services** for availability + pricing (extract from route handlers without behavior change)  
- Add **admin calendar read-only** view from `bookings` + `roomBlocks`  
- **Additive MongoDB fields** only; preserve existing `rooms`, `bookings`, `roomBlocks` shape  
- Document and implement **pending hold policy** (business decision: keep, TTL, or confirm-only holds)  

## Documentation map

| File | Contents |
|------|----------|
| `01_EXISTING_SYSTEM_AUDIT.md` | Architecture, public site, admin UX |
| `02_ROOM_MANAGEMENT_AUDIT.md` | Room model and capabilities |
| `03_RESERVATION_MANAGEMENT_AUDIT.md` | Booking lifecycle, availability engine |
| `04_DATABASE_ARCHITECTURE.md` | Collections, ER diagram, indexes |
| `05_API_AND_INTEGRATIONS.md` | API inventory, integrations |
| `06_BOOKING_SYSTEM_GAP_ANALYSIS.md` | Feature comparison table |
| `07_PROPOSED_ARCHITECTURE.md` | Target model and ER (proposed) |
| `08_MIGRATION_STRATEGY.md` | Compatibility and rollout |
| `09_BUSINESS_REQUIREMENTS.md` | Questions for owner |
| `10_IMPLEMENTATION_ROADMAP.md` | Phased delivery plan |
| `RIVERWOOD_COMPLETE_AUDIT.md` | Self-contained consolidated report |

## Audit constraints respected

- No application source changes, DB migrations, dependency installs, or production access  
- Lint attempted: **not executed successfully** (`next` binary missing — `node_modules` not present in audit environment)  
- E2E: scripts in `package.json` but `tests/` and `playwright.config.ts` are gitignored / absent from tree  

## Evidence classification legend

Used throughout deliverables:

- **Verified from source** — file paths and logic read in repo  
- **Verified through safe local execution** — only `npm run lint` attempted (failed: no deps)  
- **Inferred** — hosting platform, production data volumes  
- **Missing** — not found in repo  
- **Unable to verify** — requires runtime DB or live environment  