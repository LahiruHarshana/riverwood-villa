# Publication root cause

## Observed defect

Phase 06 screenshot `docs/riverwood-upgrade/phase-06/screenshots/21-review-complete.png` showed a complete checklist:

- Public name and URL slug
- Description
- Base nightly rate
- Guest capacity
- Bedrooms and bathrooms
- At least one photo

The same page also showed **Resolve blockers before publishing. Draft saves remain available.** and a disabled **Publish Room** button.

## Trace

Publication was controlled by several independent checks:

| Layer | What it inspected | Result on the Phase 06 fixture |
| --- | --- | --- |
| Visible checklist | Presence of identity, description, rate, occupancy, beds, bathrooms, and photos | All complete |
| Client Zod publish schema | `publishRoomWizardSchema`, including `mediaItemSchema` | Failed |
| Server publish validation | Same publish schema after draft merge | Failed |
| Publication eligibility | Schema issues plus sleeping, bathroom, photo, and inventory rules | Blocked |
| Inventory configuration | Multi-unit restriction while Inventory V2 is disabled | Not the cause; planned units were 0 |
| Button disabled condition | `!eligibility.canPublish` | Disabled |

The review checklist only asked whether photos existed. It did not run the media URL schema.

## Root cause

`mediaItemSchema` required `z.string().url()`. The Phase 06 visual fixture used site-relative property photos such as `/villa/villa-bedroom-canopy.jpg`. Those paths are valid application assets and loaded in the gallery, but they are not absolute URLs.

`publishRoomWizardSchema.safeParse()` therefore failed on `media[].url`. Eligibility treated that as a publication blocker. The review UI at the time hid issues whose severity was not displayed as a required checklist failure, so the checklist stayed green while **Publish Room** stayed disabled.

This was a schema mismatch, not a missing business field.

## Correction

1. Media URLs now accept absolute `http(s)` URLs **or** site-relative paths that start with `/`.
2. Frontend and server both use `evaluatePublicationEligibilityReport()`.
3. Every blocking issue is rendered on Review & Publish.
4. A complete checklist can no longer coexist with an unexplained disabled Publish button.

Valid publication requirements were kept: identity, description length, occupancy, sleeping arrangements, bathrooms, cover photo, and base price. Multi-unit publication remains blocked while Inventory V2 is disabled.
