# Visual Corrections (Phase 04A)

## Layout and sidebar

- **Root cause:** Fixed sidebar with `margin-left` on main content caused overlap at several widths.
- **Fix:** `admin-ops-layout` CSS grid; sidebar in column 1 (sticky ≥768px), main in column 2 with `minmax(0, 1fr)`.
- **Mobile drawer:** `is-expanded-overlay` forces full width and labels even when desktop collapsed preference is stored.

## Mobile reservations overflow

- Cards use `max-width: 100%`, `min-w-0`, and truncated meta rows.
- Added reference, total with currency, and explicit “View details” affordance.

## Currency and references

- `formatMoney` emits `CURR amount` without FX conversion.
- Synthetic LKR fixture uses `currency: "LKR"`, `total: 85000`, `bookingReference: RW-2025-LKR-06`.
- Tables use `reservationReferenceLabel` + `title` for full reference.

## Dashboard

- Two-column metric grid on mobile.
- Quick actions reduced; single “View Website” remains in top bar.
- Recent reservations respect per-row currency.

## Reservation details

- Aside column ordered first below 1280px (reference, actions, payment).
- Cancellation modal: “Keep reservation” / “Cancel reservation”; no automatic guest notification claim.

## Screenshots

Captures use `data-disable-admin-animations`, `networkidle`, and `animations: "disabled"` for Playwright stability.