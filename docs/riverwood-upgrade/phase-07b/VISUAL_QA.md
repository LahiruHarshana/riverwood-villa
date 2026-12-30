# Phase 07B visual QA

Screenshots were captured from isolated Playwright runs against real admin APIs and an isolated MongoDB replica set. Each required state was inspected.

| Screen | Result | Notes |
| --- | --- | --- |
| Seasonal rate list | PASS | Synthetic Peak is listed as active configuration |
| Seasonal rate editor | PASS | Dates, amount, priority and room type are visible |
| Overlap conflict | PASS | Equal-priority overlap message is shown |
| Weekend configuration | PASS | Friday/Saturday, 10% increase, stacking policy |
| Daily override | PASS | 2026-08-12 override USD 180.00 |
| Occupancy configuration | PASS | Included guests 2, extra adult USD 10.00 |
| Nightly price breakdown | PASS | Nights 100 / 150 / 180, occupancy 20, subtotal 490 |
| USD/LKR preview | PASS | FX USD to LKR at 300, occupancy extras LKR 18,000.00 |
| Mobile pricing screen | PASS | Mobile preview shows calculated LKR totals and nightly rows |

Hashes are unique. No production data was used.
