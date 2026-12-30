# Concurrency and audit

Daily overrides use document versions. Stale writes return HTTP 409.

Bulk apply stores a preview fingerprint of daily rates, seasons, plans, restrictions and weekend pricing. If source data changes, apply is rejected and staff can refresh and re-preview.

`calendarLock` coordinates bulk writes in a MongoDB transaction. `calendarBatches` stores idempotency keys. `calendarEvents` records actor, timestamp and before/after values.

Rollback of a failed bulk transaction leaves no partial daily overrides. Historical booking snapshots are not rewritten. Removing a later override cannot reconstruct a previous public booking price.
