# Riverwood Villa Weligama — Complete System Audit (Phase 00)

**Self-contained report for architects without repository access.**  
**Audit date:** 2026-12-22 | **Repo:** `riverwood-villa` | **Live:** https://riverwoodvillaweligama.com/

---

## 1. Executive summary

Riverwood Villa is a **Next.js 16** full-stack website with an **admin panel** for **rooms** and **booking requests**. Operational data lives in **MongoDB** (rooms, bookings, per-night room blocks, analytics). **Firebase** provides **admin authentication** only. Guests use a **request-to-book** flow: availability search → submit → **pending** booking with **inventory held** via `roomBlocks` until staff **confirm** or **cancel**.

The upgrade target is **extranet-style** room configuration, inventory, rates, and reservation operations. The current system is a strong marketing site with a **minimal PMS**—single listing per bookable room, flat nightly rate, no calendar, no physical room assignment, no rate plans.

**Do not implement** until stakeholders review this document and `09_BUSINESS_REQUIREMENTS.md`.

---

## 2. Technology stack

| Layer | Choice |
|-------|--------|
| Framework | Next.js 16 App Router, React 19, TypeScript |
| Styling | Tailwind 3 + large custom CSS (`globals.css`) |
| Data | MongoDB native driver (`mongodb` package) |
| Auth | Firebase Auth + `__session` HTTP-only cookie (ID token) |
| Forms | react-hook-form + Zod |
| Images | Cloudinary (`next-cloudinary`) |
| Email | Resend (optional env) |
| Messaging | Meta WhatsApp API on booking; CallMeBot alternate route |
| Hosting | **Inferred** Node hosting; canonical domain in `lib/site-config.ts` |

**Legacy naming:** `lib/firestore/rooms.ts` and `bookings.ts` are **HTTP client wrappers**, not Firestore. README still mentions Firestore utilities.

---

## 3. Architecture diagram

```mermaid
flowchart TB
  subgraph public [Public browser]
    HP[Home / Rooms pages]
    BS[BookingSearch component]
  end
  subgraph admin [Admin browser]
    AD[Admin dashboard / rooms / bookings]
    FB[Firebase Auth login]
  end
  subgraph next [Next.js server]
    API_P[/api/availability / bookings / rooms]
    API_A[/api/admin/*]
    MW[middleware.ts cookie check]
  end
  subgraph data [MongoDB]
    R[(rooms)]
    B[(bookings)]
    RB[(roomBlocks)]
    AN[(analytics)]
  end
  HP --> BS
  BS --> API_P
  AD --> API_A
  FB --> API_A
  MW --> AD
  API_P --> R
  API_P --> RB
  API_P --> B
  API_A --> R
  API_A --> B
  API_A --> AN
```

---

## 4. Directory responsibilities

| Path | Role |
|------|------|
| `app/page.tsx` | Marketing homepage + `#book` |
| `app/rooms/*` | Rooms marketing + dynamic room pages |
| `app/admin/*` | Admin UI |
| `app/api/*` | REST handlers |
| `lib/mongodb.ts` | Connection + indexes |
| `lib/public-rooms.ts` | SSR public room queries |
| `middleware.ts` | Admin cookie redirect |

---

## 5. Public routes

| URL | Purpose |
|-----|---------|
| `/` | Homepage, booking search, room showcase |
| `/rooms` | Availability section |
| `/rooms/[slug]` | Room detail (MongoDB slug) |
| `/villa-weligama`, `/experiences`, `/gallery`, `/contact`, `/things-to-do-in-weligama` | Marketing |
| `/blog/weligama-travel-guide-riverwood-villa` | SEO blog |

**Guest journey:** Search dates → `GET /api/availability` → select room → guest form → `POST /api/bookings` → pending + blocks → success + WhatsApp link.

**Not available:** booking lookup, online payment, multi-room cart, instant confirmation.

---

## 6. Admin modules

| Route | Features |
|-------|----------|
| `/admin` | Stats, recent bookings, upcoming check-ins (7d), pending queue |
| `/admin/rooms` | CRUD, Cloudinary images, amenities tags |
| `/admin/bookings` | Filter by status, search, table |
| `/admin/bookings/[id]` | Confirm/cancel, WhatsApp templates, delete if cancelled |
| `/admin/login` | Email/password Firebase |

**Navigation:** Dashboard, Rooms, Bookings only (`Sidebar.tsx`).

**Auth gap:** Admin APIs check cookie **exists**, not valid Firebase token.

---

## 7. Room model (field summary)

Each `rooms` document = **one bookable listing** (implicit quantity 1).

| Field | Notes |
|-------|-------|
| name, slug, description | Admin form |
| shortDescription, sortOrder | DB/seed; not in admin form |
| pricePerNight, maxGuests, bedrooms, bathrooms | Admin |
| amenities[] | Free text |
| images[] | Cloudinary URLs |
| isAvailable → status active/inactive | Public filter |

**Delete room:** hard delete, no booking guard.

---

## 8. Booking model (field summary)

| Field | Notes |
|-------|-------|
| status | `pending` \| `confirmed` \| `cancelled` |
| roomId, roomName | Snapshot |
| checkIn, checkOut, nightKeys[], nights | UTC date keys |
| guest* | PII on document |
| pricePerNight, subtotal, taxes, total, currency | Frozen at create |
| paymentMethod, paymentStatus | Not in admin TS type |
| source | `website` |

**Statuses:**

```mermaid
stateDiagram-v2
  [*] --> pending: Website POST
  pending --> confirmed: Admin
  pending --> cancelled: Admin
  confirmed --> cancelled: Admin
```

---

## 9. Inventory (`roomBlocks`)

One document per **roomId + dateKey** for occupied/blocked nights.

- Created on booking (type `booking`, status `pending`, active true)  
- Unique index on `(roomId, dateKey)` where `active: true`  
- Cancel sets `active: false`  
- Availability API excludes rooms with any active block in stay nights  

**Pending bookings consume inventory** until cancelled.

**Checkout day:** excluded from `nightKeys` (standard overnight model).

---

## 10. Availability algorithm

```
nightKeys = [checkIn, checkOut) in UTC calendar days
rooms = find isAvailable true
blocks = active blocks for dateKey in nightKeys
return rooms not in blocked set, maxGuests >= guests, status active
total = pricePerNight * len(nightKeys)
```

Max stay: **30 nights** (`MAX_STAY_NIGHTS`).

**Concurrency:** Mongo transaction on create + duplicate key → HTTP 409.

---

## 11. Pricing

- **Authoritative:** `rooms.pricePerNight` at booking time on server  
- **Taxes:** always 0 in code  
- **No** seasonal/weekend/person pricing  
- **Currency:** `NEXT_PUBLIC_BOOKING_CURRENCY` or room.currency (default USD)

**Hypothetical:** 95 USD/night × 3 nights = 285 USD total stored on booking.

---

## 12. API inventory

**Public**

| Method | Path |
|--------|------|
| GET | `/api/rooms` |
| GET | `/api/availability` |
| POST | `/api/bookings` |
| POST | `/api/analytics/view` |

**Admin (session cookie)**

| Method | Path |
|--------|------|
| GET/POST | `/api/admin/rooms` |
| GET/PATCH/DELETE | `/api/admin/rooms/[id]` |
| GET | `/api/admin/bookings` |
| GET/PATCH/DELETE | `/api/admin/bookings/[id]` |
| GET | `/api/admin/analytics?date=` |

**Auth:** POST `/api/auth/session`, POST `/api/auth/logout`

---

## 13. Integrations

| Service | Env vars (names only) | Booking? |
|---------|----------------------|----------|
| Resend | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Guest email on create |
| Meta WhatsApp | `WHATSAPP_*` | Admin alert on create |
| CallMeBot | `CALLMEBOT_*` | `/api/notify-booking` only |
| Cloudinary | `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Room images |
| Firebase | `NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_SERVICE_ACCOUNT` | Admin login |
| MongoDB | `MONGODB_URI`, `MONGODB_DB_NAME`, `MONGODB_ROOMS_COLLECTION` | All data |

**Missing:** payment gateways, channel managers, iCal, cron jobs.

---

## 14. Database ER (current)

```mermaid
erDiagram
  ROOMS ||--o{ BOOKINGS : roomId
  BOOKINGS ||--|{ ROOM_BLOCKS : bookingId
  ROOMS ||--o{ ROOM_BLOCKS : roomId
```

Collections: `rooms`, `bookings`, `roomBlocks`, `analytics`.

---

## 15. Gap analysis (condensed)

| Area | Status |
|------|--------|
| Physical rooms / assignment | Missing |
| Rate plans / daily rates | Missing |
| Reservation calendar | Missing |
| Manual booking | Missing |
| Maintenance blocks UI | Missing |
| Payment tracking UI | Partial |
| Multi-room booking | Missing |
| Admin JWT verification | Needs fix |
| Extranet parity | Early stage |

Full table: `06_BOOKING_SYSTEM_GAP_ANALYSIS.md`.

---

## 16. Proposed direction (summary)

- **Extend** MongoDB model with `roomUnits`, `dailyRates`, optional `guests`, `payments`  
- **Centralize** inventory/pricing services  
- **Hybrid inventory:** room type + physical units for small villa  
- **Preserve** slugs, booking snapshots, `roomBlocks` mechanism  
- Details: `07_PROPOSED_ARCHITECTURE.md`, migration: `08_MIGRATION_STRATEGY.md`

---

## 17. Implementation phases (summary)

1. Auth hardening + shared inventory library + safe deletes  
2. Calendar + maintenance blocks  
3. Physical units + assignment  
4. Daily rates  
5. Manual booking + edits + guest profiles  
6. Payments + reporting  
7. Channels / instant book (optional)  

Details: `10_IMPLEMENTATION_ROADMAP.md`.

**Recommended first phase:** Phase 1 (correctness and security).

---

## 18. Business decisions required

See `09_BUSINESS_REQUIREMENTS.md` — especially:

- Physical room map  
- Pending hold policy  
- Whole-villa booking  
- Currency/tax/deposits  
- Channel strategy  

---

## 19. Quality baseline

| Check | Result |
|-------|--------|
| Unit/integration tests | Not in repo |
| Playwright | Scripts only; config/tests gitignored |
| `npm run lint` | Not run (no `node_modules`) |
| Build | Not run |

---

## 20. Audit compliance

- No application source modified  
- No database operations performed  
- No credentials reproduced  
- Documentation only under `docs/riverwood-upgrade/`

---

## 21. Document index

| File |
|------|
| `00_EXECUTIVE_SUMMARY.md` |
| `01_EXISTING_SYSTEM_AUDIT.md` |
| `02_ROOM_MANAGEMENT_AUDIT.md` |
| `03_RESERVATION_MANAGEMENT_AUDIT.md` |
| `04_DATABASE_ARCHITECTURE.md` |
| `05_API_AND_INTEGRATIONS.md` |
| `06_BOOKING_SYSTEM_GAP_ANALYSIS.md` |
| `07_PROPOSED_ARCHITECTURE.md` |
| `08_MIGRATION_STRATEGY.md` |
| `09_BUSINESS_REQUIREMENTS.md` |
| `10_IMPLEMENTATION_ROADMAP.md` |