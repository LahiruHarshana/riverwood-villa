# Sections 09–10 — API, Business Logic, Integrations

## Public APIs

| Method | Route | Handler file | Auth | Purpose |
|--------|-------|--------------|------|---------|
| GET | `/api/rooms` | `app/api/rooms/route.ts` | None | List public rooms |
| GET | `/api/availability` | `app/api/availability/route.ts` | None | Date/guest availability |
| POST | `/api/bookings` | `app/api/bookings/route.ts` | None | Create pending booking + blocks |
| POST | `/api/analytics/view` | `app/api/analytics/view/route.ts` | None | Increment daily views |
| POST | `/api/notify-booking` | `app/api/notify-booking/route.ts` | None | CallMeBot notify by bookingId |
| POST | `/api/auth/session` | `app/api/auth/session/route.ts` | Firebase ID token in body | Set `__session` cookie |
| POST | `/api/auth/logout` | `app/api/auth/logout/route.ts` | Cookie | Clear session |

### POST `/api/bookings` — contract (verified)

**Request (Zod):** `roomId`, `guestName`, `guestEmail`, `guestPhone`, `checkIn`, `checkOut`, `guests` (≥1), `specialRequests?`, `paymentMethod?` (`pay_at_hotel` \| `bank_transfer`, default pay_at_hotel)

**Response 201:** `{ bookingId, status: "pending" }`

**Errors:** 400 validation, 404 room, 409 conflict/unavailable

**Side effects:** Mongo transaction, Resend email (if env set), Meta WhatsApp to admin (if env set)

### GET `/api/availability` — query params

`checkIn`, `checkOut` (date strings), `guests` (default 1)

**Response:** `{ checkIn, checkOut, guests, nights, rooms[] }` with per-room `total`, `available: true`

## Admin APIs

All use `requireAdminSession()` — **cookie presence only**.

| Method | Route | File |
|--------|-------|------|
| GET/POST | `/api/admin/rooms` | `app/api/admin/rooms/route.ts` |
| GET/PATCH/DELETE | `/api/admin/rooms/[id]` | `app/api/admin/rooms/[id]/route.ts` |
| GET | `/api/admin/bookings` | `app/api/admin/bookings/route.ts` |
| GET/PATCH/DELETE | `/api/admin/bookings/[id]` | `app/api/admin/bookings/[id]/route.ts` |
| GET | `/api/admin/analytics?date=` | `app/api/admin/analytics/route.ts` |

**PATCH booking:** body `{ status: "confirmed" | "cancelled" }`

**DELETE booking:** only if already `cancelled`; deletes booking + `roomBlocks` by `bookingId`

## Client “service” modules (duplicate boundary)

| Module | Role | Consumers |
|--------|------|-----------|
| `lib/firestore/rooms.ts` | Admin room CRUD fetch | `useRooms`, admin pages, `RoomForm` |
| `lib/firestore/bookings.ts` | Admin booking fetch/update | `useBookings`, admin pages |
| `lib/public-rooms.ts` | Server-only public room queries | `app/rooms/[slug]`, sitemap, `/api/rooms` |
| `BookingSearch` | Public availability + POST booking | Homepage, `/rooms` |
| `BookingForm` | Legacy duplicate flow | **Unused** |

**Duplicated logic:** `parseStayDate`, `enumerateNightKeys`, `dateKey` in both `availability/route.ts` and `bookings/route.ts`; money formatting in multiple components.

**Centralization opportunity:** shared `@/lib/stay-dates` and `@/lib/inventory` module preserving identical behavior.

## Integrations

| Integration | Implementation | Env vars (names only) | Trigger | Connected to booking? |
|-------------|----------------|-------------------------|---------|------------------------|
| Resend email | `fetch` in `bookings/route.ts` | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | POST booking | Yes (guest email) |
| Meta WhatsApp | Graph API in `bookings/route.ts` | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ADMIN_PHONE` | POST booking | Yes (admin) |
| CallMeBot | `lib/callmebot.ts` | `CALLMEBOT_PHONE`, `CALLMEBOT_APIKEY` | `POST /api/notify-booking` | Optional/legacy |
| Guest WhatsApp links | `lib/whatsapp.ts`, `NEXT_PUBLIC_WHATSAPP_NUMBER` | Public | UI only | After submit |
| Cloudinary | `ImageUploader` | `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, upload preset `unsigned_preset` | Admin upload | Room media |
| Firebase Auth | Client + Admin verify on login | `NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_SERVICE_ACCOUNT` | Admin login | Indirect |
| MongoDB Atlas | `lib/mongodb.ts` | `MONGODB_URI`, etc. | All persistence | Yes |

**Not found:** Stripe/PayPal, Booking.com, Airbnb, Agoda, channel manager, iCal, SMS provider (besides WhatsApp), webhooks, cron/scheduled jobs.

### Failure handling

- Email/WhatsApp on booking: `Promise.allSettled` — booking still succeeds if notifications fail  
- CallMeBot: logs warning, returns false  
- Missing credentials: console.warn, skip  

### Retry

No automatic retry queues for notifications.

## Admin UI integration points

- `GuestWhatsAppComposer` — manual deep links, not server-sent guest WhatsApp API  
- `WhatsAppButton` — opens `wa.me` style URL  

## Security notes (audit finding)

- Public booking and availability endpoints are unauthenticated (expected for guest flow)  
- Admin APIs should verify Firebase token — **currently not verified** after cookie set  