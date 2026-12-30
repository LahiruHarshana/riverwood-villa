# Pricing preview

Route: `/admin/rates/preview`  
API: `POST /api/admin/pricing/preview`

The administrator can simulate a stay without creating a booking. All totals are calculated on the server. Client-submitted monetary totals are ignored.

The preview reports eligible and ineligible plans, nightly breakdown, accommodation subtotal, tax/service state, deposit and remaining amount.

Unconfigured taxes are labelled `unconfigured`. Explicit zero taxes are labelled `configured_zero`.

Notice: Pricing preview only. No inventory is held and no booking is created.

The preview does not claim sellable availability.
