# Dashboard Metrics

Endpoint: `GET /api/admin/dashboard/summary`  
Service: `lib/services/dashboard-summary.ts`  
Timezone: `Asia/Colombo` (`propertyLocalDateKey`)

| Metric | Definition | Source |
|--------|------------|--------|
| Total reservations | Count of all booking documents | `bookings` collection |
| Pending requests | `status === pending` | `bookings` |
| Confirmed reservations | `status === confirmed` | `bookings` |
| Today's arrivals | Confirmed where `dateKey(checkIn) === propertyDate` | `bookings` |
| Today's departures | Confirmed where `dateKey(checkOut) === propertyDate` | `bookings` |
| Active room listings | Room types with `isAvailable !== false` | `rooms` collection |

Operations tabs and recent table use the same serialized booking rows (no fabricated IDs or percentages).

**Website analytics:** `analytics` collection document for `propertyDate` (`count` field) — labeled separately from reservation metrics.

**Not shown:** fake occupancy, revenue rollups mixing currencies, or physical unit counts.