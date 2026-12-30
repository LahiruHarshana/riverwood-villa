# Phase 11 remaining limitations

- Inventory V2 remains disabled. Live physical-unit assignment, drag-to-move and unit reassignment stay unavailable in the default application configuration.
- Simulated V2 unit and villa rows can appear while Inventory V2 is disabled. Those rows are labeled and are not live availability.
- Date changes use the existing reservation modification drawer. Drag-to-move was not added.
- A successful browser date-change commit was not exercised. Conflict preview and rollback were verified.
- Isolated V2 unit occupancy was verified only inside integration tests that enabled V2 for that process.
- The 1280px desktop capture clips the rightmost multi-week columns. Staff can scroll the timeline horizontally.
- At widths of 900px and below the timeline switches to stacked stay cards.
- Production databases and production indexes were not modified.
- Public rate-plan sales remain disabled. Historical pricing snapshots are not rewritten unless staff confirm a date change with an explicit pricing decision.
