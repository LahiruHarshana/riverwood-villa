# Rate plan database

Additive collections:

| Collection | Purpose |
| --- | --- |
| `ratePlans` | Commercial rate plan documents |
| `ratePlanEvents` | Administrative mutation history |
| `ratePlanGraphLock` | Transactional graph coordination singleton |

## Indexes

Created only on isolated `riverwood_test_*` databases:

- unique `normalizedCode`
- `{ lifecycleStatus, displayOrder, updatedAt }`
- `{ applicableRoomTypeIds, lifecycleStatus }`
- `{ parentRatePlanId }`
- `{ updatedAt }`
- `{ appliesToEntireVilla, villaConfigurationId }`
- `ratePlanEvents { ratePlanId, createdAt }`

Setup: `MONGODB_URI=... MONGODB_DB_NAME=riverwood_test_... node scripts/rate-plan-indexes-setup.mjs`

The script refuses non-test database names. Production index creation was not run.

## Rollback

Drop `ratePlans`, `ratePlanEvents` and `ratePlanGraphLock` on the isolated database. Legacy `rooms` and `bookings` documents are unchanged.

Villa documents may receive optional `basePriceMinor` and `currency`. These fields are never inferred from room sums and do not enable public villa sales.
