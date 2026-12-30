# Phase 12 activation boundaries

Saving booking settings records configuration. It does not activate a new public booking engine.

## Still inactive after save

| Capability | Saved? | Active for public traffic? |
| --- | --- | --- |
| Manual confirmation | Yes | Public requests stay pending |
| Automatic confirmation | Can be saved | No. Later activation gate required |
| Pending hold duration | Yes | Existing holds are not rewritten |
| Admin stay limits | Yes | Public stay remains 1–30 nights |
| Multi-room and villa options | Yes | Blocked while Inventory V2 is off |
| Taxes, deposits, cancellation | Yes if entered | Not applied to public totals |
| Approved FX | Yes if entered | Public quotes stay on the legacy path |
| Notification preferences | Yes | Public booking keeps the current send path |
| Inventory V2 | No | Remains disabled |
| Public rate-plan sales | No | Remains disabled |

## Later activation gate

Automatic public confirmation, public stay-policy enforcement, public tax/deposit application and public rate-plan sales require a later explicit activation after owner approval. Phase 12 stores those values only.

`activation.publicBookingPolicyEnabled`, `activation.automaticConfirmationActivated` and `activation.publicRatePlansActivated` remain false. The save path rejects attempts to turn them on.

## Inventory authority

Legacy public booking continues to use `roomBlocks`. Inventory V2 continues to use `inventoryNights` only when the environment flag is enabled. Settings save does not change that authority.
