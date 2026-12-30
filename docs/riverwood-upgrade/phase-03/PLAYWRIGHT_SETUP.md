# Playwright Setup (Phase 03B)

## Config

- `playwright.config.ts` — default port `3002`, base URL `http://localhost:3002`
- Uses **system Google Chrome** via `PLAYWRIGHT_CHANNEL=chrome` in `npm run test:e2e` (avoids bundled browser download in constrained environments)
- Vitest remains isolated: only `tests/unit/**` and `tests/integration/**`

## Auth strategy

**Mocked UI verification (not real Firebase auth):**

1. Middleware satisfied with non-empty `__session` cookie (fixture token only).
2. `page.route('**/api/admin/**')` returns synthetic JSON from `tests/e2e/fixtures/synthetic-data.ts`.
3. Booking list mocks apply the same filter helpers as the server (`lib/admin/booking-filters`).

No production credentials, no auth bypass routes, no `NEXT_PUBLIC` bypass flags.

## Commands

```bash
npm run test:e2e
PLAYWRIGHT_SKIP_WEBSERVER=1 PLAYWRIGHT_BASE_URL=http://localhost:3002 npm run test:e2e
```

## Ignored artifacts

`playwright-report/`, `test-results/`, `playwright/.auth/` (see `.gitignore`)