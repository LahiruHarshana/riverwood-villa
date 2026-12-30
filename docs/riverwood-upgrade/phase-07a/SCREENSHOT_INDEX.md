# Phase 07A screenshot index

Generated from PNG file bytes. Dimensions are read from the PNG IHDR chunk. Hashes are SHA-256 of the complete file.

Verified files: 25

| File | Dimensions | Bytes | SHA-256 | Route | Interaction state | Verification method |
| --- | --- | --- | --- | --- | --- | --- |
| `01-rate-plans-desktop.png` | 1280×1217 | 627965 | `ee027a22fb1fcbbc78198e4e45d55ed9dc2acc438ecf2168227ede060da8b886` | /admin/rates/plans | Populated list with 5 active synthetic plans and Actions menu open | Isolated Playwright desktop, real APIs |
| `02-rate-plans-mobile.png` | 1081×7783 | 1560152 | `a8ccbc1c0d21480ffd73592df6b0755928af843d7906a8aea1ba27b1d69e23f8` | /admin/rates/plans | Mobile cards for 5 active plans | Isolated Playwright mobile, real APIs |
| `03-rate-plan-templates.png` | 1280×720 | 571099 | `9250d4ca13ca836d8ac582ddeb8214dc21b1972e445f8e7f55ba2823b7ce3b5e` | /admin/rates/plans/new | Template chooser before prices are invented | Isolated Playwright desktop |
| `04-general-information.png` | 1280×918 | 540170 | `4745553acdf960f595136c0135130e551bf1cb71d1b3040e870a7b9b22444218` | /admin/rates/plans/new | Standard Rate name and STANDARD code entered | Isolated Playwright desktop |
| `05-room-applicability.png` | 1280×720 | 534764 | `99f600b3ab39a1afc12c866634ba9ea8198e91368be0f3f8b8a0c1f9662401a7` | /admin/rates/plans/:id/edit | Deluxe River View Double Room selected | Isolated Playwright desktop |
| `06-independent-pricing.png` | 1280×777 | 531973 | `ff511a8560d2ca318cd8f4fc4b12bdc32459bfdb956c013fe70813ad88c2222f` | /admin/rates/plans/:id/edit | Independent nightly price 100 | Isolated Playwright desktop |
| `07-derived-percentage.png` | 1280×883 | 540159 | `f39a08f7e52b68ebcf15badaf489ca0593b4a81cf1333386ae92898f9149b493` | /admin/rates/plans/:id/edit | Non-refundable decrease 15% from Standard Rate | Isolated Playwright desktop |
| `08-derived-fixed-amount.png` | 1280×883 | 539861 | `d6cf9ffb0353488ef563e56313f931fbda98c6624946e337c235d4f41faec7c3` | /admin/rates/plans/:id/edit | Breakfast Included increase USD 15 | Isolated Playwright desktop |
| `09-meal-inclusions.png` | 1280×1004 | 538884 | `b1a841bcf9c12d9939b8179f632c9ec257357313a52d6cc634cd53d5e78f2918` | /admin/rates/plans/:id/edit | Meal arrangement step | Isolated Playwright desktop |
| `10-cancellation-policy.png` | 1280×720 | 512727 | `271b7234514a873c2b319ab11b72a83c7ced3233ec0896cf991dbf6e003a89fd` | /admin/rates/plans/:id/edit | Non-refundable cancellation selected | Isolated Playwright desktop viewport |
| `11-payment-policy.png` | 1280×720 | 505056 | `b633ff76f2ff0bad8623bc5966b9c7173b2d62836f6fa98113ee499db81acd13` | /admin/rates/plans/:id/edit | Pay at Property, Bank Transfer and prepayment controls | Isolated Playwright desktop viewport |
| `12-booking-restrictions.png` | 1280×972 | 558585 | `6974f0776562cfc7e7af99c925b17d95fb90878a432441429476b86577caaaff` | /admin/rates/plans/:id/edit | Booking rules step | Isolated Playwright desktop |
| `13-review-rate-plan.png` | 1280×919 | 600018 | `607dfd0127aaf93508c17bbf09e8b7779bbad25b2f57b22547e7da2861611043` | /admin/rates/plans/:id/edit | Review summary with server nightly USD 100.00 and 3-night total USD 300.00 | Isolated Playwright desktop, real preview API |
| `14-rate-plan-details.png` | 1280×1034 | 579630 | `23e834a71542ba5cd2ea3b290a579f482a83e3504cd6855d6732c770704d1f42` | /admin/rates/plans/:id | Standard Rate detail before activation | Isolated Playwright desktop |
| `15-rate-dependencies.png` | 1280×720 | 554545 | `65a2887a318e2688b6c8a8e7aac3b65325d90ec5e4cd64f2eb6eda301580635c` | /admin/rates/plans/:id | Standard Rate parent with derived children | Isolated Playwright desktop viewport |
| `16-pricing-preview.png` | 1280×3218 | 862216 | `06d8f209f3b2b37762a0ace5cd9550cfeeac1622e6c79aae737e069c23f00273` | /admin/rates/preview | 3-night preview totals Standard 300, Non-refundable 255, Breakfast 345 | Isolated Playwright desktop, real preview API |
| `17-rate-comparison.png` | 1280×720 | 583086 | `764f9f98d93c9c3e6e7e847a6df01186ca9df54371524a140156a15199a82119` | /admin/rates/preview | Comparison table for the same stay | Isolated Playwright desktop viewport |
| `18-ineligible-rate-plan.png` | 1280×2824 | 800795 | `77c8b9211cd6e51106758e13bc0ec8bc93e53b72d9c9299b899157e97f575698` | /admin/rates/preview | Early Bird ineligible for short advance window | Isolated Playwright desktop |
| `19-deposit-preview.png` | 1280×3218 | 864715 | `0b71b53413625159e53b65d90afe1987b1b0027b63ae538cdbc3de309a301427` | /admin/rates/preview | Standard Rate 20% deposit USD 60.00 remaining USD 240.00 | Isolated Playwright desktop, real preview API |
| `20-parent-price-updated.png` | 1280×3218 | 865251 | `0f6550bce3b7d0c3927731ee92afd6dfc3f5702b1e64657c504fd867a6d83002` | /admin/rates/preview | Derived totals after base price change to 120 | Isolated Playwright desktop |
| `21-circular-dependency-error.png` | 1280×993 | 551661 | `906dceb8546a1668954ccf8e80ca28a7419ad8d752ec2a12fcbc201e0bbfc720` | /admin/rates/plans/:id/edit | Circular dependency rejected | Isolated Playwright desktop |
| `22-archive-dependency-warning.png` | 1280×1206 | 618105 | `9c4f30a400e5f9e9700c1b682a147e0708354f2a6c84ffcedc7fa5cc1163c172` | /admin/rates/plans/:id | Archive blocked with child plan names | Isolated Playwright desktop |
| `23-mobile-rate-wizard.png` | 1081×2780 | 1158806 | `e872e4bc8c7fe7f2413e6a458e4977feb3107baa8b97dfed7e8700243fa7a27e` | /admin/rates/plans/new | Mobile general information step | Isolated Playwright mobile |
| `24-mobile-pricing-preview.png` | 1081×9573 | 2089407 | `c15b34b1b1eea08d7351afec58d712108736890c49ac479006a3923568362df7` | /admin/rates/preview | Mobile preview totals | Isolated Playwright mobile |
| `25-villa-rate-configuration.png` | 1280×858 | 560046 | `7a85e5af4e1a5810e57563c8d6f9fe1be92fde84205bb55db6275f2d092d0f07` | /admin/rates/plans/new | Entire villa applicability and explicit price controls | Isolated Playwright desktop |
