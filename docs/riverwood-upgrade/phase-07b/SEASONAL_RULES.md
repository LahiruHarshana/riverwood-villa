# Seasonal rules

A season stores name, internal code, inclusive start and end dates, room types, optional rate plans, entire-villa applicability, adjustment, priority, lifecycle and version.

## Adjustments

- Fixed nightly rate
- Percentage increase or decrease
- Fixed amount increase or decrease

## Overlaps

Overlapping active seasons that share accommodation and rate-plan scope are allowed only when priorities differ. The higher priority wins. Equal-priority overlaps are rejected as configuration conflicts.

Draft, inactive and archived seasons do not participate in resolution.

## Dates

Stay dates are property-local calendar keys. Checkout is exclusive. Tests use synthetic dates such as 2026-08-10 to 2026-08-13. Real property seasons were not invented.
