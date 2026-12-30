# Currency and rounding

Supported currencies: USD and LKR.

New calculations use integer minor units. Legacy `pricePerNight` major units are converted at the boundary with half-up rounding.

Percentages are stored as basis points. Each nightly percentage adjustment is rounded half-up to the nearest minor unit. Stay totals sum nightly minor amounts.

Policy: half-up after each nightly percentage adjustment; no floating-point accumulation.

Cross-currency preview requires an approved manual FX rate from booking settings. Missing FX blocks the preview. Real exchange rates are never hard-coded. USD and LKR totals are never combined without conversion.

Values outside the safe integer range are rejected.
