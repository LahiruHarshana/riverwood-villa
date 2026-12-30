# Phase 06C visual QA report

Independent review of the 25 targeted screenshots after the isolated publication and production-isolation runs.

## Findings

| File | Finding |
| --- | --- |
| 01 | Eligible review shows a complete checklist and an enabled Publish Room button. Legacy physical-room warning is visible and does not block publication. |
| 02 | Description needs attention, blocker text is visible, Publish Room is disabled. |
| 03 / 04 | Published Phase 06C Live Room appears in admin at USD 95. |
| 05 | Public detail route loads the published name, description, rate, and local property photo. |
| 06 | Published room draft shows unpublished USD 120 and Return to review. |
| 07 | Guest preview shows unpublished description and rate, with booking disabled. |
| 08 | After Publish Changes, admin list shows USD 120. |
| 09 | Multi-unit blocker is visible and Publish Room is disabled. |
| 10 | Stale-version banner is visible and the unsaved local name remains on screen. |
| 11 | Alternative double-or-twin arrangement is configured without adding a second bedroom. |
| 12 | Bathroom 2 is visible; summary shows 2 bath. |
| 13 | Generated preview rows A01, A02, and A03 are visible before confirmation. |
| 14 / 15 | Room Types and Physical Rooms agree: 2 configured, 1 in service, 1 out of service, 1 archived. |
| 16 / 17 | Villa configuration and out-of-service warning are visible. Public activation remains disabled. |
| 18 / 20 | Isolated mapping proposal and approval show actor and history. |
| 19 | Conflict details identify A01 as proposed on two listings. |
| 21 | All 14 readiness checks are present. Production activation is not ready. |
| 22–24 | Mobile wizard, photo gallery, and review keep Previous, Save Draft, Preview, and Continue/Publish accessible. |
| 25 | Production build redirected the wizard to login. Add test photo is absent. This does not show the authenticated production photo manager. |

## Residual visual notes

- Physical-room villa inclusion remains **Unknown mapping** until a mapping is approved. That is an explanatory state, not a blank cell.
- Readiness screenshot 21 shows Entire villa configuration as Needs setup because that isolated capture had not saved a villa configuration.
- Mobile photo cards sit close to the sticky footer; fields remain reachable.
- No screenshot-specific CSS was used to hide layout defects.

## Evidence status

Publication screenshots 01–10 used genuine isolated database persistence. Screenshot 25 is production-build isolation evidence at the login boundary.
