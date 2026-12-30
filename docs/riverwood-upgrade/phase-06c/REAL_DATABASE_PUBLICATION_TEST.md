# Real database publication test

## Environment

- Command: `npm run test:e2e:publication`
- Config: `playwright.publication.config.ts`
- Server: `scripts/start-isolated-publication-server.mjs`
- Database: disposable MongoDB replica set, database name `riverwood_test_publication_*`
- Auth: test-process-only isolated administrator cookie
- Inventory V2: disabled
- Media: local `/villa/*` fixture photos
- Wizard, room-management, and publication APIs were **not** mocked

Firebase Authentication Emulator was not available in this environment (`firebase` CLI not installed). Browser Firebase login remains unverified. Isolated auth is refused when `NODE_ENV=production`.

## Scenario results

| Scenario | Result | Evidence |
| --- | --- | --- |
| A. Eligible single-room publication | PASS | Browser publish, MongoDB `lifecycleStatus=published`, price 95, public `/api/rooms`, `/rooms/{slug}` |
| B. Edit published room | PASS | Draft price 120 stayed unpublished until Publish Changes; public data then updated |
| C. Incomplete publication | PASS | Visible description blocker, disabled Publish, step navigation |
| D. Multi-unit publication with V2 disabled | PASS | Publish blocked, draft retained, no live units created |
| E. Stale draft version | PASS | Conflict banner, Reload latest version, local edits preserved |
| F. Duplicate slug | PASS | Friendly slug conflict, no second published route |
| G. Failed publication rollback | PASS | Simulated isolated failure left the previous published description intact |

## Persistence checks

Scenario A reads the isolated MongoDB `rooms` document after the real Publish Room click and asserts:

- `lifecycleStatus === "published"`
- `pricePerNight === 95`
- `isAvailable === true`

Public list and detail routes are then loaded from the same isolated server.
