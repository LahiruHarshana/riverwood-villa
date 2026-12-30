# Section 01–03, 11, 15 — Existing System Audit

## 1. Project overview

### 1.1 Architecture

**Verified from source:** Single Next.js application serving:

- Public marketing site (App Router pages under `app/`)
- Admin panel (`app/admin/*`)
- REST-style Route Handlers (`app/api/*`)
- Shared React components (`components/`), hooks (`hooks/`), server utilities (`lib/`)

There is **no monorepo** and **no separate backend service**.

```
riverwood-villa/
├── app/                    # Pages, layouts, API routes
│   ├── admin/              # Admin UI
│   ├── api/                # Route handlers
│   ├── rooms/              # Public room listing + detail
│   └── …                   # Marketing pages (home, gallery, blog, etc.)
├── components/
│   ├── admin/              # Admin shell, forms, tables
│   ├── booking/            # Availability search + booking request UI
│   ├── rooms/              # Public room showcase
│   └── site/               # Header, footer, marketing shell
├── hooks/                  # useAuth, useRooms, useBookings
├── lib/                    # MongoDB, Firebase, Cloudinary, SEO
├── public/                 # Static villa imagery
├── scripts/seed-rooms.js   # Optional MongoDB room seed (not run in audit)
└── middleware.ts           # Admin route cookie gate
```

### 1.2 Runtime and tooling

| Item | Detail | Evidence |
|------|--------|----------|
| Node | Not pinned in repo | — |
| Package manager | npm | `package-lock.json` |
| Scripts | `dev`, `build`, `start`, `lint`, `seed:rooms`, `test:e2e*` | `package.json` |
| TypeScript | `tsconfig.json` with `@/` paths | `tsconfig.json` |
| Lint | `next lint` | `package.json` |
| E2E | Playwright scripts listed; `tests/`, `playwright.config.ts` **gitignored** | `.gitignore`, no test files in tree |
| Deployment config | No `vercel.json` in repo | Glob search |
| Hosting | **Inferred:** Next.js on Node; canonical URL `https://riverwoodvillaweligama.com` | `lib/site-config.ts`, `next.config.ts` |

### 1.3 Cross-cutting libraries

| Concern | Library |
|---------|---------|
| Dates | `date-fns` (dependency; booking UI mostly native `Date`) |
| Calendar UI | `react-day-picker` (dependency; primary booking UI uses `<input type="date">`) |
| Motion | GSAP, Lenis | `app/page.tsx`, admin dashboard |
| Alerts | SweetAlert2 | Admin room delete, booking cancel |
| Icons | lucide-react | Throughout |

### 1.4 Data access pattern

- **Server:** `mongodb` driver via `getMongoDb()` / transactions via `getMongoClient()` (`lib/mongodb.ts`)
- **Client admin:** fetch wrappers in `lib/firestore/rooms.ts` and `lib/firestore/bookings.ts` (misnamed; they call `/api/admin/*`, not Firestore)
- **No ORM/ODM**

---

## 2. Public website audit

### 2.1 Route inventory

| URL | File | Responsibility |
|-----|------|----------------|
| `/` | `app/page.tsx` | Homepage, hero booking (`BookingSearch`), `PublicRoomsSection`, gallery narrative |
| `/rooms` | `app/rooms/page.tsx` | Rooms marketing + `#availability` `BookingSearch` |
| `/rooms/[slug]` | `app/rooms/[slug]/page.tsx` | SSR room detail from MongoDB by `slug` |
| `/villa-weligama` | `app/villa-weligama/page.tsx` | Villa story |
| `/experiences` | `app/experiences/page.tsx` | Experiences |
| `/things-to-do-in-weligama` | `app/things-to-do-in-weligama/page.tsx` | Local guide |
| `/gallery` | `app/gallery/page.tsx` | Static image gallery |
| `/contact` | `app/contact/page.tsx` | Contact + link to `/#book` |
| `/blog/weligama-travel-guide-riverwood-villa` | `app/blog/.../page.tsx` | Long-form blog |
| `/sitemap.xml` | `app/sitemap.ts` | Static URLs + dynamic room slugs |
| `/robots.txt` | `app/robots.ts` | Crawl rules |

**API consumed by public site:**

| Endpoint | Consumer |
|----------|----------|
| `GET /api/rooms` | `PublicRoomsSection` |
| `GET /api/availability` | `BookingSearch` |
| `POST /api/bookings` | `BookingSearch` |
| `POST /api/analytics/view` | `PageTracker` (if mounted) |

### 2.2 Guest booking journey (verified)

```mermaid
flowchart LR
  A[Visit site] --> B[Enter dates + guests]
  B --> C[GET /api/availability]
  C --> D[Select room from results]
  D --> E[Guest details + payment preference]
  E --> F[POST /api/bookings]
  F --> G[Status pending + night blocks]
  G --> H[Email via Resend optional]
  G --> I[WhatsApp admin optional]
  F --> J[Success UI + guest WhatsApp deep link]
```

1. User searches dates on homepage (`#book`), `/rooms`, or deep-linked query params (`checkIn`, `checkOut`, `guests`, `room` slug).  
2. `BookingSearch` calls `/api/availability` — filters rooms by `isAvailable`, `status`, `maxGuests`, and **blocked nights** in `roomBlocks`.  
3. User selects a room, opens request form, submits to `/api/bookings`.  
4. Server validates, runs **MongoDB transaction**: insert `bookings` + `roomBlocks` per night, `status: pending`.  
5. UI shows “Booking request sent” and optional WhatsApp link (`NEXT_PUBLIC_WHATSAPP_NUMBER`).  

**Booking model:** **Request + manual confirmation** (not instant book). Copy matches implementation (“request”, “we will contact you”). Admin confirms via PATCH status `confirmed`.

**Not implemented on public site:**

- Guest booking lookup by reference  
- Online payment capture  
- Real-time price beyond `pricePerNight * nights`  
- Multi-room cart  

**Legacy / unused component:** `components/BookingForm.tsx` is **not imported** by any page (grep). Primary flow is `BookingSearch`.

### 2.3 Public vs. implementation nuances

| Public message | Implementation |
|----------------|----------------|
| “Book direct” / availability | Availability excludes blocked nights; does not show “pending” vs “confirmed” distinction to guest |
| Payment choice (pay at hotel / bank transfer) | Stored on booking; no automated bank instructions except email copy for bank transfer |
| Room detail pricing | Static `pricePerNight`; not revalidated against search dates on detail page |

---

## 3. Admin panel audit

### 3.1 Authentication and authorization

| Step | Mechanism | File |
|------|-----------|------|
| Login | `signInWithEmailAndPassword` | `app/admin/login/page.tsx` |
| Session | POST `/api/auth/session` stores Firebase **ID token** in `__session` cookie | `app/api/auth/session/route.ts` |
| Page guard | Middleware requires cookie on `/admin/*` except login | `middleware.ts` |
| API guard | `requireAdminSession()` → **cookie non-empty only** | All `app/api/admin/*` |

**Verified gap:** Admin APIs do **not** call `verifyIdToken` per request. **Inferred risk:** any client presenting a non-empty `__session` cookie could call admin APIs until middleware/page flow is bypassed via direct API access.

**Roles / permissions:** **Missing** — single admin population via Firebase Auth; no RBAC in code.

### 3.2 Navigation inventory

| Label | Route | Actions | APIs |
|-------|-------|---------|------|
| Overview | `/admin` | Dashboard stats | `/api/admin/rooms`, `/api/admin/bookings`, `/api/admin/analytics` |
| Rooms | `/admin/rooms` | List, search, delete | GET/DELETE `/api/admin/rooms`, `/api/admin/rooms/[id]` |
| Rooms | `/admin/rooms/new` | Create | POST `/api/admin/rooms` |
| Rooms | `/admin/rooms/[id]/edit` | Update | GET/PATCH `/api/admin/rooms/[id]` |
| Bookings | `/admin/bookings` | Filter, search, delete cancelled | GET `/api/admin/bookings`, DELETE `[id]` |
| Bookings | `/admin/bookings/[id]` | Confirm, cancel, WhatsApp templates | GET/PATCH `/api/admin/bookings/[id]` |

**Unrelated features that must keep working:** Analytics page views (`analytics` collection), marketing pages (unchanged in audit), blog, contact, gallery, SEO (`lib/seo.ts`, JsonLd).

### 3.3 Admin UI system

- **Layout:** `AdminShell`, `Sidebar`, `AdminTopBar` — responsive with mobile drawer (`components/admin/Sidebar.tsx`)
- **Design tokens:** `app/admin/admin.css` CSS variables (`--ra-*`)
- **Forms:** Sectioned panels (`RoomForm`), Cloudinary uploader
- **Tables:** `BookingTable` with TanStack Table
- **Feedback:** Spinner, SweetAlert2, status badges
- **No** drawers/modals for room edit (dedicated pages)

### 3.4 Administrator task experience (source-based)

| Task | Current UX |
|------|------------|
| Add room | Single-page form: name, slug, description, price, capacity, amenities, images, `isAvailable` |
| Edit room | Same form at `/admin/rooms/[id]/edit` |
| Upload images | Cloudinary widget, up to 8 images, order = array order |
| Update price | `pricePerNight` field only |
| Block room | Toggle `isAvailable` off → `status: inactive`; **no per-date block UI** |
| View reservations | Bookings table + detail page |
| Confirm / cancel | PATCH status; updates linked `roomBlocks` |
| Manual reservation | **Missing** |
| Assign physical room | **Missing** |
| Today arrivals / departures | Dashboard “upcoming check-ins” (next 7 days), not dedicated ops view |

---

## 11. Admin UX summary (room + reservation)

Strengths: cohesive visual design, clear booking detail with WhatsApp composer (`GuestWhatsAppComposer`), filter chips on bookings list.

Gaps: no inventory calendar, no bulk actions, no export, no payment fields in UI (total shown; `paymentMethod` / `paymentStatus` not in admin TypeScript `Booking` type but exist in MongoDB on create).

---

## 15. Testing and quality baseline

| Check | Result |
|-------|--------|
| Unit tests | **Not available** in repository |
| Integration tests | **Not available** |
| E2E (Playwright) | Scripts in `package.json`; config/tests **gitignored / absent** |
| `npm run lint` | **Not executed** — `next: command not found` (no `node_modules`) |
| `npm run build` | **Not executed** — would require install + possibly env/MongoDB |
| Type-check | No dedicated script; relies on `next build` |

**Recommended future tests** (see roadmap doc): availability night enumeration, concurrent booking 409, cancel releases blocks, admin auth verification, migration reconciliation.