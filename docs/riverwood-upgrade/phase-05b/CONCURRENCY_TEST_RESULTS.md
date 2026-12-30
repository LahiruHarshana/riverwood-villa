# Concurrency test results

Suite: `tests/integration/physical-inventory-concurrency.test.ts`  
Environment: `mongodb-memory-server` replica set via `createTestMongo`, V2 indexes ensured per test helper.

| Scenario | Result |
| --- | --- |
| Duplicate normalized room number (concurrent create) | PASS — unique index + one rejected |
| Bulk idempotency key replay | PASS |
| Bulk rollback on conflict | PASS |
| Archive blocked with future allocations | PASS |
| Restore archived unit | PASS |
| Last-unit double booking (isolated room type) | PASS |
| Maintenance block vs reservation | PASS |
| Modify then release reservation | PASS |

All 8 tests passed in local run (`npm run test:integration`).