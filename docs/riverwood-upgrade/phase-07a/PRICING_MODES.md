# Pricing modes

## Room base

Uses the applicable room's existing `pricePerNight`, converted to minor units at the domain boundary. Entire-villa room-base pricing requires an explicit villa `basePriceMinor`.

## Independent

Each selected room type stores its own nightly minor amount. A single independent price is never assumed for every room type.

## Derived percentage

`parent ± percent` using integer basis points. Direction is stored separately from the magnitude.

## Derived fixed amount

`parent ± amountMinor` in the same currency as the parent.

Invalid, negative or zero calculated nightly prices are rejected. Values are not clamped to zero.

Daily, seasonal and occupancy engines remain out of scope for Phase 07B.
