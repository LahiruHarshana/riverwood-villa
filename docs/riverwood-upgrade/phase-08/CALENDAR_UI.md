# Calendar UI

The calendar uses the Riverwood Ops shell, navy sidebar and `--ops-*` tokens.

## Views

- Default: 14 days
- Additional: 7 days, 14 days, 28 days, Month
- Timezone: property timezone, default `Asia/Colombo`
- Date keys are `YYYY-MM-DD` and are not shifted by UTC conversion

## Desktop and tablet

A horizontal scroll container holds the grid. Accommodation labels and date headers stay sticky. Room groups expand and collapse. Restriction rows can be shown or hidden.

## Mobile

The phone layout is date-focused. Staff pick a date, review each accommodation, and edit through an accessible dialog. Twenty-eight columns are not squeezed onto a phone screen.

## Notices

The page states that Inventory V2 is disabled and that configured units are not live sellable availability.

## Restrictions form

Staff set a date range, room type, optional rate plan, minimum stay, maximum stay, CTA, CTD and stop sell. The form wraps within the page so controls remain reachable on desktop widths.
