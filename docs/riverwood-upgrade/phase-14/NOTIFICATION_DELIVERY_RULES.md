# Phase 14 notification delivery rules

## Events

| Event | When intent is created | Channels sent only if enabled |
| --- | --- | --- |
| `booking_request` | After a public or pending manual booking commits | Guest email if `emailGuestOnCreate`; admin WhatsApp if `whatsappAdminOnCreate` |
| `staff_confirmation` | After a reservation is confirmed | Guest email if `emailGuestOnConfirm` |
| `cancellation_or_decline` | After cancel or decline | Guest email if `emailGuestOnCancel` |
| `payment_recorded` | Defined; not sent until a dedicated setting exists | None |
| `pre_arrival` | Defined; not sent until a dedicated setting exists | None |

## Outbox

- Intent is written after the reservation or payment transaction commits
- Duplicate idempotency keys are ignored
- Automatic processing sends only `queued` rows
- Failed rows wait for an explicit admin retry
- A failed Resend or Meta WhatsApp call does not roll back the booking or payment
- Templates are rendered at send time and are not stored
- Logs and API responses keep a short error summary and redact credentials
- Full guest message bodies are not logged

## Status wording

| Status | Meaning |
| --- | --- |
| Queued | Intent recorded, send not finished |
| Sent | Provider accepted the API request. Guest receipt is not confirmed |
| Failed | Provider rejected the request or the destination was missing |
| Delivery unknown | The provider call ended without a reliable accept or reject |

Retries require confirmation, stop after three attempts, and cannot retry a sent row.

## Manual WhatsApp

The existing guest WhatsApp deep-link composer remains a staff-operated action. It is labelled separately from server-sent notification history.
