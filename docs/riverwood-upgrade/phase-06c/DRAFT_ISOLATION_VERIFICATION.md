# Draft isolation verification

## Browser evidence

Scenario B published a room, then changed description and nightly rate and saved a draft.

- Reload restored the unpublished draft values in the editor.
- Public `/api/rooms` still returned the previously published price.
- Guest preview displayed the unpublished draft description and USD 120 rate.
- Publish Changes then updated the public listing.

Screenshot `06-published-room-draft-edit.png` shows the published room with unpublished rate USD 120. Screenshot `07-guest-preview-unpublished-changes.png` shows the draft preview banner.

## Integration evidence

`tests/integration/phase-06c-publication.test.ts` publishes a listing, inserts a historical booking snapshot and a legacy `roomBlocks` document, then saves an unpublished draft.

After the draft save:

- Public room description and price remained the published values.
- After Publish Changes, public price updated.
- Booking snapshot `{ roomName, pricePerNight: 95 }` was unchanged.
- Legacy block dates and `active: true` were unchanged.
