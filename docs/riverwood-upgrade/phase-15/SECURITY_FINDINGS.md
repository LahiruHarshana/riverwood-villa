# Phase 15 security and authorization findings

## Boundaries verified

- Unauthenticated `GET /api/admin/reservations` returns 401
- Unauthenticated `GET /api/admin/rooms` returns 401
- Unauthenticated `/admin` redirects to `/admin/login`
- Isolated test auth is refused in production (`NODE_ENV` or `VERCEL_ENV`)
- Isolated test auth also requires `MONGODB_DB_NAME` to start with `riverwood_test_`
- Isolated servers refuse non-test database names
- Fake notification providers are used for `riverwood_test_*` databases
- Isolated servers clear Resend and WhatsApp credentials

## Residual findings

- Admin access remains all-or-nothing. Staff RBAC is still an optional owner decision from Phase 01.
- Isolated test cookies are HMAC values for local QA only. They are not a production login path.
- Public booking still creates pending requests. Confirmation remains a staff action while production gates stay off.
- Browser automation could not set the httpOnly isolated session cookie, so live admin data pages were verified through Playwright rather than the Cursor browser tab.
- Login fields are labelled. Playwright confirmed Tab reaches an input, button or link on desktop config B.

No production credentials, guest records or payment data were accessed.
