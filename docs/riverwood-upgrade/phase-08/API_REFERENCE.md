# API reference

All routes require verified admin authorization.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/rates/calendar` | Load a bounded calendar range |
| POST | `/api/admin/rates/calendar/preview` | Preview, save or remove a daily override |
| POST | `/api/admin/rates/calendar/bulk-preview` | Preview a bulk rate change |
| POST | `/api/admin/rates/calendar/bulk-apply` | Apply a confirmed bulk change |
| GET | `/api/admin/rates/calendar/history` | Bounded change history |
| GET | `/api/admin/rates/restrictions` | List restrictions |
| POST | `/api/admin/rates/restrictions` | Create a restriction |
| PATCH | `/api/admin/rates/restrictions/[id]` | Update a restriction |
| POST | `/api/admin/rates/restrictions/[id]/archive` | Archive a restriction |

Existing `/api/admin/daily-overrides` endpoints remain available.

Date ranges are bounded to 31 days. Bulk batches are bounded to 200 cells. Internal notes are not exposed publicly.
