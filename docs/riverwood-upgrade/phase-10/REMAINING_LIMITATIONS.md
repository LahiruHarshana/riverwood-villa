# Phase 10 remaining limitations

- Inventory V2 remains disabled. Multi-room and entire-villa creates stay unavailable in the default application configuration.
- Isolated V2 multi-room and villa creates were verified only inside integration tests that enabled V2 for that process.
- Manual booking quotes use recorded room `pricePerNight` or villa `basePriceMinor`. Public rate-plan sales remain disabled.
- Taxes and service charges are applied only when booking settings record them. Deposit and FX are stored as not recorded.
- Notification delivery is separate from create and does not send email or WhatsApp.
- The interactive reservation calendar is not part of this phase.
- Production databases and production indexes were not modified.
- WhatsApp sending remains a staff-operated composer action and was not exercised against a live WhatsApp account.
