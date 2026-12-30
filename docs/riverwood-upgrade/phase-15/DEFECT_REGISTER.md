# Phase 15 defect register

| ID | Severity | Classification | Finding | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| P15-01 | High | Product | Isolated or E2E runtime could still target a non-test database if env leaked | `assertSafeRuntimeDatabase` refuses names that do not start with `riverwood_test_` | Fixed |
| P15-02 | High | Product | Isolated tests could send real notifications if provider env was incomplete | Fake provider also when DB name starts with `riverwood_test_`; isolated servers clear Resend/WhatsApp keys | Fixed |
| P15-03 | Medium | Product | Physical rooms and rates calendar always said Inventory V2 was disabled | Notices now follow `isInventoryV2Enabled()` | Fixed |
| P15-04 | Medium | Product | Incomplete unit or villa seed documents crashed admin APIs | Serializers tolerate missing dates, version and unit arrays | Fixed |
| P15-05 | Medium | Product | Isolated production build hung on `/sitemap.xml` | Sitemap room lookup times out after 8s; MongoDB selection timeout 8s | Fixed |
| P15-06 | Low | Product | Mobile reservations showed **Page 1 of 1** twice | Parent list pagination remains; nested `BookingTable` pagination is hidden | Fixed |
| P15-07 | Low | Test | Rates desktop first run missed `Deposit USD 60.00` | Wait for plan checkboxes and preview results | Fixed |
| P15-08 | Low | Test | Public booking mobile double-submit timed out | Fire two DOM clicks instead of two actionability waits | Fixed |
| P15-09 | Low | Test | Mocked bathroom screenshot waited for a step that had not finished saving | Wait for **Add bathroom** | Fixed |
| P15-10 | Low | Visual | Tablet reservation table clips Payment and Balance | Horizontal scroll exists; columns remain clipped in the 1024px capture | Open, non-blocking |
| P15-11 | Low | Visual | Tablet timeline clips guest names | Names truncate at the viewport edge | Open, non-blocking |
| P15-12 | Low | Visual | Mobile mapping table clips Status | Table requires horizontal scroll | Open, non-blocking |
| P15-13 | Low | Visual | Mobile reservation search placeholder is clipped | Existing admin filter layout | Open, non-blocking |
| P15-14 | Low | Visual | Public mobile menu overlay leaves hero heading visible | Marketing navigation; Phase 15 did not restyle public pages | Open, owner review |
| P15-15 | Info | Test | Full-page public screenshots were unusable because of Lenis/GSAP | Recaptured as viewport screenshots | Fixed |

No production data was used to reproduce or fix these items.
