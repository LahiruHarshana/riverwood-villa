# Phase 07A visual QA report

Independent review of the 25 targeted screenshots after the isolated rate-plan browser run.

## Findings

| File | Finding |
| --- | --- |
| 01 | Rate Plans list shows 5 active synthetic plans, summary cards, filters and an opened Actions menu including Archive. Configuration-only notice is visible. |
| 02 | Mobile cards show the same 5 plans with lifecycle actions. |
| 03 | Templates are offered without inventing prices or activating plans. |
| 04–06 | General information, room applicability and independent USD 100 pricing are populated. |
| 07–08 | Derived 15% decrease and USD 15 increase are visible with parent Standard Rate. |
| 09–12 | Meal, cancellation, payment and booking-rule steps are populated. |
| 13 | Review shows Deluxe River View Double Room, server nightly USD 100.00 and 3-night total USD 300.00. |
| 14–15 | Detail and dependency hierarchy list derived children of Standard Rate. |
| 16–17 | Preview and comparison table show USD 300.00 / 255.00 / 345.00 / 240.00 and Long Stay ineligible. |
| 18 | Early Bird and Long Stay show exact ineligibility reasons. |
| 19 | Standard Rate deposit USD 60.00 and remaining USD 240.00 after a synthetic 20% deposit fixture. |
| 20 | After base price 120, Standard total USD 360.00 and Non-refundable USD 306.00. |
| 21 | Circular dependency error names Standard Rate. |
| 22 | Archive is blocked and names Non-refundable, Breakfast Included, Early Bird and Long Stay. |
| 23–24 | Mobile wizard and preview keep actions reachable and show calculated totals. |
| 25 | Entire villa can be selected; missing villa base rate is explicit; prices are not summed from rooms. |

## Viewport checks

The isolated rates suite opened Rate Plans and Pricing Preview at 1920×1080, 1440×900, 1280×800, 1024×768 and 768×1024, and opened Rate Plans plus the create wizard at 393×852 and 375×812. Required screenshot files were captured at Playwright desktop 1280 and Pixel 5.

## Residual visual notes

- Sidebar labels such as Rates & Availability remain truncated in the existing ops sidebar width.
- Desktop table actions use an expandable Actions menu to avoid clipped buttons.
- Mobile metric-card labels are compact on the long full-page capture.
- No screenshot-specific CSS was used to hide layout defects.

## Evidence status

Screenshots 01–25 used genuine isolated MongoDB persistence and real admin APIs. Mocked visual suites were kept separate.
