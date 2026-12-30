# Section 16 — Business Requirements to Clarify

Prioritized questions **not answerable from code alone**. Defaults are recommendations only—not adopted for implementation.

## P0 — Blocks design

### 1. Physical inventory model

- **Question:** How many physical guest rooms exist, and how do they map to current website “rooms”?  
- **Why:** Determines RoomUnit vs quantity model.  
- **Options:** (A) 1:1 with current listings (B) Fewer physical rooms than listings (C) Whole-villa rental only  
- **Default:** A — one unit per current `rooms` document  
- **Blocks:** Yes  

### 2. Pending request inventory holds

- **Question:** Should a pending website request block dates until confirmed, expire after N hours, or hold only after admin review?  
- **Why:** Current code **holds on submit** (`roomBlocks` active pending).  
- **Options:** Keep | TTL auto-release | Hold only when confirmed  
- **Default:** Keep (matches today) with optional 48h TTL  
- **Blocks:** Yes  

### 3. Instant booking vs manual approval

- **Question:** Should guests ever see “confirmed” without staff action?  
- **Why:** Drives payment integration and public copy.  
- **Options:** Always manual | Instant when card paid | Hybrid by season  
- **Default:** Manual (matches site)  
- **Blocks:** Payment phase  

## P1 — Operations

### 4. Entire villa vs individual rooms

- **Question:** Can guests book the full property exclusively, and does that block all rooms?  
- **Why:** Shared inventory rules.  
- **Options:** No | Yes as separate product | Yes packages multi-room  
- **Default:** Individual rooms only until confirmed  
- **Blocks:** Inventory engine  

### 5. Multi-room single reservation

- **Question:** One booking with multiple room lines?  
- **Options:** No (today) | Yes, common | Rare  
- **Default:** No for v1 upgrade  
- **Blocks:** Schema for `items[]`  

### 6. Check-in / check-out times

- **Question:** Official times and grace for same-day turnover?  
- **Default:** 14:00 / 11:00 (industry common) — **must confirm**  
- **Blocks:** Ops UI  

### 7. Children and infants

- **Question:** Count toward `maxGuests`? Extra beds? Pricing?  
- **Default:** All guests count toward `maxGuests`; no child rate v1  
- **Blocks:** Pricing rules  

### 8. Currency, tax, service charge

- **Question:** Bill in USD or LKR? Taxes included?  
- **Evidence:** Code defaults USD via env.  
- **Blocks:** Invoicing  

### 9. Deposits and payment methods

- **Question:** % deposit, bank details workflow, on-property only?  
- **Evidence:** WhatsApp template mentions 30% — not enforced in system.  
- **Blocks:** Payments module  

### 10. Cancellation and refund policy

- **Question:** Tiers by days before arrival?  
- **Blocks:** Cancellation UX + payment refunds  

## P2 — Commercial

### 11. Seasonal and weekend rates

- **Question:** Need calendar pricing? Which seasons?  
- **Default:** Start with base rate + manual daily overrides  
- **Blocks:** Rate calendar scope  

### 12. Minimum / maximum stay rules

- **Question:** Peak season min nights?  
- **Evidence:** API max 30 nights only.  

### 13. External channels

- **Question:** Booking.com, Airbnb, manual CSV — need source tracking and iCal sync?  
- **Default:** Manual entry of external bookings in admin v2  
- **Blocks:** Channel manager scope  

### 14. Staff roles

- **Question:** Owner-only vs front desk vs housekeeping logins?  
- **Evidence:** Single Firebase auth pool.  
- **Blocks:** RBAC design  

### 15. Required reports

- **Question:** Occupancy %, ADR, arrivals PDF, tax report?  
- **Default:** Dashboard + CSV export mid-term  

## P3 — Nice to have

### 16. Breakfast / meal plans as rate plans  
### 17. Automatic guest emails on confirm/cancel  
### 18. Housekeeping room status (clean/dirty)  

---

**Process:** Owner sign-off on P0–P1 before schema commitments beyond additive fields.