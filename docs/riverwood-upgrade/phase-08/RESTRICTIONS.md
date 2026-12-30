# Restrictions

Calendar restrictions support minimum stay, maximum stay, closed to arrival, closed to departure and stop sell.

## Semantics

- CTA applies to the check-in date.
- CTD applies to the check-out date.
- Stop sell applies to occupied nights.
- Checkout day is excluded from occupied nights.
- Minimum stay cannot exceed maximum stay.
- Maximum stay cannot exceed the global booking-settings limit.

## Overlap

Overlapping active rules are merged conservatively: highest minimum stay, lowest maximum stay, and any CTA, CTD or stop-sell flag. The winning rule is reported as explicit or inherited.

Commercial stop sell is separate from physical maintenance blocks.

Stay evaluation matches a restriction only when the stay’s rate plan matches a plan-specific rule. The unfiltered calendar display includes plan-specific restrictions for the room so staff can see them without selecting a rate-plan filter.
