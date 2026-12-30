# Sitemap room lookup fallback

## Documented behaviour

`/sitemap.xml` always includes the static marketing URLs.

Published room URLs are added only after a successful room lookup.

| Case | Result |
| --- | --- |
| Normal data | Static URLs plus one URL per published room |
| Empty room collection | Static URLs only. This is a valid empty catalogue, not a lookup failure. |
| Database timeout or unavailable database | Sitemap generation throws. The error is logged as `Sitemap room lookup failed`. Room URLs are not silently omitted. |

There is no silent fallback that drops published room URLs after a timeout.

## Why the Phase 15 timeout changed

Phase 15 added an 8 second timeout so isolated builds would not hang on `/sitemap.xml`. The catch path returned static pages only, which could hide a database failure.

Phase 15B keeps a bounded lookup timeout, then rethrows the error so the failure stays observable. The sitemap lookup timeout is 15 seconds. MongoDB selection timeout remains 8 seconds. Sitemap generation queries published rooms directly and does not create indexes during the lookup. Empty catalogues still emit static URLs only. Lookup failures fail the request or the production build instead of omitting room URLs.
