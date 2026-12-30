# Phase 01 — Data Migration Strategy

## Preserve

Room `_id`s, slugs, public URLs, images, amenities strings, bookings, guest fields, historical prices, payment fields, legacy `roomBlocks`, analytics.

**Seed file 12 rooms ≠ production inventory.** Do not invent or auto-publish room numbers.

## Phases

### A. Backup

Owner-operated MongoDB snapshot + export JSON of `rooms`, `bookings`, `roomBlocks`, `analytics`.

### B. Additive schema

Create empty collections: `roomUnits`, `inventoryNights`, `reservationItems`, `ratePlans`, `dailyRates`, `seasonalRates`, `restrictions`, `villaConfigurations`, `bookingSettings`, `payments`, `reservationEvents`, `roomAmenities`.  
Add fields to `rooms` / `bookings` without removing legacy fields.

### C. Settings seed

Insert `bookingSettings` with **legacy-compatible** defaults (manual confirm, holds on, no expiry, USD base, maxStay 30).

### D. Room lifecycle backfill

Map `isAvailable`/`status` → `lifecycleStatus`; set `schema` markers; keep public behavior identical.

### E. Unit mapping (human-approved)

Admin UI “Migration console”:

1. For each room type, propose **1 draft unit** (roomNumber empty or `TBD-{slug}-1`).  
2. Owner edits real numbers / adds units / marks types as marketing-only.  
3. Approve mapping → `operationalStatus: in_service` only when approved.  
4. **Never auto-publish** invented numbers.

### F. inventoryNights backfill

For each active legacy `roomBlocks`:

- Resolve `roomId` → approved unit (fail report if 0 or >1 without choice)  
- Insert `inventoryNights` with same dateKey/bookingId  
- Dry-run report: matched, orphan blocks, ambiguous types, duplicate conflicts  

### G. Booking upgrade

- Generate `reference` for existing bookings if missing  
- Create one `reservationItems` from legacy `roomId`  
- Set `schemaVersion: 2` when item exists  
- Copy price fields into `pricingSnapshot` / minor units conversion  

### H. Dual-write window

Writers write `inventoryNights` (+ optional legacy `roomBlocks`). Readers prefer V2 when flag on.

### I. Cutover

Availability + allocate only on `inventoryNights`. Stop writing `roomBlocks`. Keep old unique index until soak period ends (dropping index is ops decision post-signoff).

### J. Villa config

Owner selects included units; enable when ready.

## Invariants / verification

- Active inventory nights unique per unit+date  
- No public draft rooms  
- Booking totals checksum before/after (minor conversion)  
- Sample date availability matches pre-cutover for single-unit mapped types  
- Orphan bookings listed for manual fix  

## Rollback / forward recovery

| Stage | Rollback |
|-------|----------|
| Before V2 read | Disable flag; legacy roomBlocks still written |
| After multi-unit bookings | **Cannot** safely return to roomId unique index; forward-fix conflicts and restore from backup only as last resort |

## Duplicate slugs / orphans

Reconciliation report; admin fixes before cutover.