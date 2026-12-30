# Safe Integration Test Setup

## Runner

- Vitest (`npm run test:unit`, `npm run test:integration`)
- Default DB: **mongodb-memory-server** replica set (transactions)
- Optional: `MONGODB_TEST_URI` for external disposable MongoDB

## Safety

- DB names must start with `riverwood_test_inventory_`
- Connected `databaseName` verified before writes
- DB dropped on teardown
- No Resend/WhatsApp calls in tests
- Synthetic guests/reservations only

## Commands

```bash
npm run test:unit
npm run test:integration
npm run typecheck
npm run lint
npm run build
```