# Defect register (Phase 06B)

| ID | Severity | Evidence | Root cause | Fix | Regression test |
| --- | --- | --- | --- | --- | --- |
| MAP-001 | P0 | `17-inventory-mapping.png` runtime overlay | `approvalStatus` missing in mock rows; UI called `.replace` on undefined | `lib/admin/inventory-mapping-ui.ts`, `InventoryMappingPage.tsx`, `admin-api-store.ts` | `phase-06b-regression`, `inventory-mapping-ui.test.ts` |
| UNIT-001 | P0 | Detail/edit skeletons | Unhandled `GET/PATCH /room-units/[id]` mocks | Stateful `admin-mocks.ts` | `phase-06b-regression` |
| AMEN-001 | P0 | `11-amenities-management.png` 501 | Missing amenities mock routes | `admin-mocks.ts` + search filter | `phase-06b-regression`, `room-amenities.test.ts` |
| BULK-001 | P0 | Confirm enabled with A01 conflict | Client confirm not gated on preview conflicts | `BulkRoomCreateForm.tsx` | `phase-06b-regression`, phase-05 capture assertion |
| PW-04B | P0 | Wizard step selector failure | Stale `Upload photos` locator / checklist label | `phase-04b-wizard.spec.ts`, photo test id | `phase-04b-wizard.spec.ts` |
| PHOTO-001 | P1 | Blank thumbnails | Remote demo URLs + capture timing | Local villa fixtures, decode wait | `phase-06-visual-capture` |
| SEARCH-001 | P1 | Wifi search empty | Naive substring search in service | `lib/admin/amenity-search.ts` | `amenity-search.test.ts` |
| READINESS-001 | P1 | Readiness dashboard sparse | API returned empty indicators | `inventory-readiness-admin.ts`, `InventoryReadinessPage.tsx` | `phase-06b-regression` |
| PUB-001 | P1 | New drafts labeled “Publish Changes” | `hasPublishedSnapshot` true for any edit route | `RoomWizard.tsx` lifecycle check | Manual / wizard E2E |