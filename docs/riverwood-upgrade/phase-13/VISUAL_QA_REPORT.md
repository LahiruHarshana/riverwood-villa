# Phase 13 visual QA

Screenshots were captured from the isolated public-booking server with `PUBLIC_BOOKING_V2=true` and Inventory V2 off.

## Guest booking

- Desktop and mobile `/rooms` search show adults, children, individual-room selection, disabled multi-room and villa options, and honest unavailable copy.
- The quote panel shows nightly amounts, tax as not recorded, and a pending-request total.
- Success copy says the request was received and does not promise payment capture or guaranteed confirmation.
- Validation, stale-quote and unavailable-room states are visible on desktop and mobile.
- The rooms page marketing header, gallery and contact pages keep the existing public styling.

## Marketing regression

Homepage, `/rooms`, gallery and contact screenshots show the existing marketing layout. Booking UI changes stay inside the booking components. Production remains on the legacy guest form while `PUBLIC_BOOKING_V2` is off.

## Notes

Full-page homepage captures are long because the marketing page is long. Isolated test rooms have no images, so room cards show the fallback icon. Real email and WhatsApp sends were skipped because credentials were absent.
