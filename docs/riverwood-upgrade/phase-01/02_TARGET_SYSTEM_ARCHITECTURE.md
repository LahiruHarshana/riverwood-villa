# Phase 01 — Target System Architecture

## 1. Principles

1. Single Next.js 16 full-stack app (App Router) — no separate backend.  
2. MongoDB native driver only — extend collections additively.  
3. Firebase Auth retained; **verified** admin session for privileged APIs.  
4. One **authoritative** inventory + availability + pricing layer shared by public and admin.  
5. Preserve public marketing surface; redesign admin ops UX.  
6. Feature flags for cutover; dual-read/write only during inventory migration window.

## 2. Logical domains

```mermaid
flowchart TB
  subgraph clients [Clients]
    PUB[Public BookingSearch]
    ADM[Admin Extranet UI]
  end
  subgraph api [Next.js Route Handlers]
    PA[Public APIs]
    AA[Admin APIs]
  end
  subgraph auth [Auth boundary]
    FA[Firebase ID token verify]
  end
  subgraph services [Shared services lib/services]
    ST[stayDates]
    INV[inventory]
    AVL[availability]
    PRC[pricing]
    CUR[currency]
    RSV[reservations]
    SET[bookingSettings]
    PAY[payments]
    EVT[reservationEvents]
    NTF[notifications]
  end
  subgraph data [MongoDB]
    ROOMS[(rooms RoomType)]
    UNITS[(roomUnits)]
    VILLA[(villaConfigurations)]
    RATES[(ratePlans dailyRates seasonalRates restrictions)]
    BOOK[(bookings)]
    ITEMS[(reservationItems)]
    INVN[(inventoryNights)]
    SETC[(bookingSettings)]
    PAYC[(payments)]
    EVTC[(reservationEvents)]
    AN[(analytics)]
  end
  PUB --> PA
  ADM --> AA
  AA --> FA
  PA --> ST & AVL & PRC & RSV
  AA --> ST & INV & AVL & PRC & CUR & RSV & SET & PAY & EVT
  RSV --> INVN
  AVL --> INVN & ROOMS & UNITS & VILLA & RATES
```

## 3. Layering

| Layer | Location | Responsibility |
|-------|----------|----------------|
| UI Admin | `app/admin/**`, `components/admin/**` | Ops UX |
| UI Public booking | `components/booking/**` | BookingSearch upgrade |
| API | `app/api/**` | Thin transport + Zod parse |
| Auth | `lib/auth/require-admin.ts` (new) | Cookie → `verifyIdToken` |
| Services | `lib/services/**` (new) | Business rules, transactions |
| Persistence | `lib/mongodb.ts` + repositories | Indexes, sessions |

**Rule:** Public and admin handlers must not re-implement availability or pricing; they call the same services.

## 4. Feature flags (deployment)

| Flag | Purpose |
|------|---------|
| `INVENTORY_V2` | Read/write `inventoryNights` as authority |
| `MULTI_ROOM_BOOKING` | Public multi-room cart |
| `ENTIRE_VILLA_BOOKING` | Public/admin villa product |
| `AUTO_CONFIRM` | Honor settings auto mode |
| `RATE_ENGINE_V2` | Rate plans + daily rates |
| `ADMIN_UI_V2` | New admin shell |

Flags live in `bookingSettings.featureFlags` and/or env for emergency kill-switch.

## 5. Admin information architecture (route map)

### Sidebar structure (proposed)

```
Dashboard
Reservations
  ├ All / Pending / Confirmed / Arrivals / Departures / In-house / Cancelled / No-shows
  └ Add reservation
Reservation Calendar
Rooms & Units
  ├ Room types
  ├ Physical rooms
  ├ Entire villa
  ├ Amenities catalog
  └ Room blocks
Rates & Availability
  ├ Availability calendar
  ├ Rate plans
  ├ Daily / seasonal pricing
  └ Restrictions / bulk
Booking Settings
```

### Complete route map

| Existing | Proposed | Responsibility | Data | Actions | Auth | Reuse | Compat |
|----------|----------|----------------|------|---------|------|-------|--------|
| `/admin` | `/admin` | Ops overview | bookings, inventory, analytics | Navigate | Admin | StatsCard, AdminPageHeader | Extend dashboard sections |
| — | `/admin` ops tabs via query or anchors | Today arrivals/departures | bookings | Open detail | Admin | FilterChips | Additive |
| `/admin/bookings` | `/admin/reservations` | List + filters | bookings, items | CRUD status | Admin | BookingTable → ReservationTable | Redirect `/admin/bookings` → `/admin/reservations` |
| `/admin/bookings/[id]` | `/admin/reservations/[id]` | Detail | booking, items, payments, events | Confirm, assign, pay… | Admin | GuestWhatsAppComposer | Redirect old IDs |
| — | `/admin/reservations/new` | Manual create wizard | availability, settings | Create | Admin | Form patterns | New |
| — | `/admin/calendar` | Physical timeline | inventoryNights, units, bookings | Block, assign, create | Admin | Drawer patterns | New |
| `/admin/rooms` | `/admin/rooms` | Room types list | rooms, unit counts | Search, publish | Admin | RoomCard extended | Keep path |
| `/admin/rooms/new` | `/admin/rooms/new` | Wizard create | rooms | Draft/publish | Admin | ImageUploader | Replace RoomForm with wizard |
| `/admin/rooms/[id]/edit` | `/admin/rooms/[id]/edit` | Wizard edit | rooms, units | Save | Admin | Wizard | Keep |
| — | `/admin/rooms/[id]/units` | Units for type | roomUnits | CRUD units | Admin | Tables | New |
| — | `/admin/villa` | Entire villa config | villaConfigurations | Edit included units | Admin | Forms | New |
| — | `/admin/amenities` | Amenity catalog | roomAmenities | CRUD | Admin | Tags | New |
| — | `/admin/blocks` | Maintenance/owner blocks | inventoryNights | Create/release | Admin | Calendar subset | New |
| — | `/admin/rates` | Rate plans list | ratePlans | CRUD | Admin | Tables | New |
| — | `/admin/rates/[id]` | Rate plan detail | ratePlans | Edit | Admin | Forms | New |
| — | `/admin/availability` | Rates & availability grid | dailyRates, restrictions, inventory | Bulk edit | Admin | Grid | New |
| — | `/admin/settings/booking` | Booking settings | bookingSettings | Save | Admin | Forms | New |
| `/admin/login` | `/admin/login` | Login | Firebase | Sign in | Public | Keep | Unchanged |

**Permissions (this release):** All authenticated Firebase admins have full access. RBAC deferred. Boundary = verified admin session only.

**Unrelated modules preserved:** Analytics views on dashboard; marketing site; blog; gallery; contact. No CRM/staff module introduced.

## 6. Public surface (protected)

| Keep unchanged | Upgrade |
|----------------|---------|
| Homepage layout, GSAP, Lenis, hero | `BookingSearch` multi-room + villa + rate plans |
| `/rooms`, `/rooms/[slug]` visual design | Quote from pricing service; capacity adults/children |
| SEO, JsonLd, sitemap patterns | Include villa product when enabled |
| SiteHeader/Footer branding | Deep-link params extended |

## 7. Compatibility strategy

- Legacy `bookings` without `items[]` treated as single-item reservations in services.  
- Legacy `roomId` = `roomTypeId`.  
- Legacy `isAvailable` / `status` mapped to publication lifecycle (see Room Management spec).  
- Legacy `roomBlocks` read during migration; after cutover, `inventoryNights` is sole writer.  
- Public `GET /api/availability` and `POST /api/bookings` gain additive response/request fields; old single-room clients still work.

## 8. Admin authorization (minimum)

```
requireAdmin():
  read __session cookie
  if missing → 401
  verifyIdToken(session) via Firebase Admin
  if invalid/expired → 401 + clear cookie
  return { uid, email }
```

Middleware may keep cookie presence check for page redirects; **APIs must verify**. No new auth provider.