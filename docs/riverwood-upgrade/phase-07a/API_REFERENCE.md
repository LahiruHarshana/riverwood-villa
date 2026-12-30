# Phase 07A API reference

All endpoints require verified administrator authorization.

| Method | Path | Purpose |
| --- | --- | --- |
| GET/POST | `/api/admin/rate-plans` | List / create draft |
| GET/PATCH | `/api/admin/rate-plans/[id]` | Detail / edit |
| POST | `/api/admin/rate-plans/[id]/duplicate` | Independent draft copy |
| POST | `/api/admin/rate-plans/[id]/activate` | Activate configuration |
| POST | `/api/admin/rate-plans/[id]/deactivate` | Deactivate |
| POST | `/api/admin/rate-plans/[id]/archive` | Archive if unreferenced |
| POST | `/api/admin/rate-plans/[id]/restore` | Restore archived plan |
| GET | `/api/admin/rate-plans/[id]/dependencies` | Parent/child graph |
| GET | `/api/admin/rate-plans/catalog` | Room and villa applicability data |
| POST | `/api/admin/rate-plans/villa-price` | Explicit villa base price |
| POST | `/api/admin/pricing/preview` | Server-calculated preview |

Structured error codes include `DUPLICATE_CODE`, `CIRCULAR_DEPENDENCY`, `PARENT_ARCHIVED`, `INVALID_ADJUSTMENT`, `EXCHANGE_RATE_REQUIRED`, `STALE_VERSION`, `MISSING_ROOM_TYPE`, `INCOMPLETE_VILLA_CONFIGURATION`, `DEPENDENCY_CONFLICT`.

Public APIs do not expose rate plans, internal notes or operational metadata.
