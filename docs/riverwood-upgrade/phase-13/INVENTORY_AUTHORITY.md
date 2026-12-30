# Phase 13 inventory authority

Public availability, quotes and booking writes use one authority at a time.

| Inventory V2 | Authority | Multi-room | Entire villa |
| --- | --- | --- | --- |
| Off | `roomBlocks` | Rejected | Rejected |
| On | `inventoryNights` | Allowed in isolated tests when settings enable it | Allowed in isolated tests when settings and villa configuration enable it |

Legacy and V2 availability are never combined into a sellable result. Isolated V2 tests allocate pending holds on `inventoryNights` and write no `roomBlocks`. A multi-room stay and an entire-villa stay compete for the same units; the loser receives 409 and no partial booking is kept.

Checkout remains exclusive. A stay from 10 to 12 occupies the nights of the 10th and 11th only.
