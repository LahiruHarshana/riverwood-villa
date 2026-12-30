# Publication eligibility

`evaluatePublicationEligibilityReport()` in `lib/domain/room-configuration/publication.ts` is the shared eligibility model for the wizard and `publishRoomFromWizard()`.

## Report shape

- `canPublish`
- `blockingIssues`
- `recommendations`
- `inventoryBlockers`
- `legacyWarnings`
- `checklist`
- `issues`

Each issue includes severity, message, field path, wizard step, explanation, and corrective action.

## Required publication blockers

- Public name and slug
- Description of at least 20 characters
- Guest occupancy
- At least one bedroom with a sleeping arrangement
- At least one bathroom
- At least one photo, with a cover
- Base nightly rate
- Minimum stay not greater than maximum stay

## Inventory activation blockers

While `INVENTORY_V2` is disabled, publishing more than one planned physical room is blocked. Draft save remains available. No live units are created by that blocked publish.

A listing with zero physical rooms may still publish as a legacy room type. That is a legacy compatibility warning, not a publication blocker.

## Recommendations and warnings

These do not disable Publish:

- Missing accommodation type
- No amenities selected
- Occupancy and bed-count consistency warnings
- Legacy publication with no physical rooms

## Review behaviour

- Failed checklist items navigate to the relevant wizard step.
- Draft values are preserved.
- **Return to review** is available after leaving review to fix a requirement.
- Every disabled Publish button has a visible explanation.
