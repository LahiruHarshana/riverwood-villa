# Phase 01 — Confirmed Business Requirements

**Status:** Owner-approved. These supersede conflicting Phase 00 recommendations.  
**Do not re-ask** the project owner to confirm these ten decisions.

## Confirmed decisions

| # | Decision | Implication for architecture |
|---|----------|------------------------------|
| 01 | Individual rooms **and** entire villa exclusive bookings | Shared physical inventory; villa is a sellable offering that allocates all included units atomically |
| 02 | Dynamic room quantity, admin-configurable | Quantity = count of `roomUnits` under a type; no hard-coded counts; no silent quantity field divergence |
| 03 | Manual **and** automatic confirmation | Configurable in `bookingSettings`; default remains **manual** (legacy) |
| 04 | Pay at Property + Bank Transfer only | No card gateways; selection ≠ paid |
| 05 | USD + LKR | Base currency configurable; manual FX; currency-specific overrides; historical snapshots |
| 06 | Custom rate plans (admin-created) | No hard-coded plan catalog; examples only |
| 07 | Multi-room reservations | One reservation aggregate + multiple items; mixed types and multi-units |
| 08 | External reservations = **manual entry** | Source tracking + external ref; no channel sync this release |
| 09 | Preserve public marketing site | Upgrade booking components only; keep URLs, SEO, design, animations |
| 10 | Redesign admin into hospitality ops dashboard | New IA; extranet-inspired UX (original Riverwood branding) |

## Architectural defaults (configurable, not silently locked as property policy)

Where exact commercial values are unknown, the system stores them in **Booking Settings** with safe defaults that match **current live behavior**:

| Setting | Initial default (legacy-compatible) | Owner may change later |
|---------|-------------------------------------|------------------------|
| Confirmation mode | `manual` | Auto |
| Pending holds | Enabled; consume inventory on submit | Duration / expire rules |
| Pending hold duration | `null` (no expiry — matches today) | Hours/days |
| Payment methods | `pay_at_property`, `bank_transfer` | Toggle each |
| Base currency | `USD` (matches `NEXT_PUBLIC_BOOKING_CURRENCY` default) | USD or LKR |
| Supported currencies | `[USD, LKR]` | — |
| Entire villa booking | Enabled (required by BR-01) | Can disable |
| Multi-room booking | Enabled (required by BR-07) | Can disable |
| Max stay nights | `30` (matches current API) | Configurable |
| Property timezone | Configurable; date keys remain UTC `YYYY-MM-DD` for compatibility | Confirm IANA zone |

## Explicitly out of scope (this release)

- Online card payment gateways  
- Automatic OTA / channel manager sync  
- Separate backend, Prisma, Mongoose, PostgreSQL, new auth provider  
- Redesign of marketing pages unrelated to booking  

## Related open decisions

See `20_REMAINING_BUSINESS_DECISIONS.md` — physical room map, check-in times, tax %, deposit %, child ages, FX source, etc. None of these block Phase 01 blueprint completion; values remain settings.