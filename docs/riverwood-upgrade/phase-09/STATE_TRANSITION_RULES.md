# Phase 09 state transition rules

Reservation status and payment status are independent. A status change does not invent or rewrite payment records.

## Allowed transitions

| From | To |
| --- | --- |
| `pending` | `confirmed`, `declined`, `expired`, `cancelled` |
| `confirmed` | `cancelled`, `checked_in`, `no_show` |
| `checked_in` | `checked_out` |
| `declined`, `expired`, `cancelled`, `checked_out`, `no_show` | none |

Same-status retries are accepted and do not append a second event.

Invalid transitions return `INVALID_TRANSITION`.

## Confirmation

`declined`, `cancelled`, `expired` and `no_show` require `confirm: true`. The admin UI asks for explicit confirmation before sending those requests.

## Inventory effects

Statuses that hold inventory: `pending`, `confirmed`, `checked_in`.

Statuses that release inventory: `declined`, `expired`, `cancelled`, `no_show`.

While Inventory V2 is disabled, release updates legacy `roomBlocks`. When V2 is enabled, release deactivates `inventoryNights`.

## Concurrency and retries

Writes accept `expectedVersion`. A stale version returns 409. Optional `idempotencyKey` values replay the original result and do not create duplicate events.
