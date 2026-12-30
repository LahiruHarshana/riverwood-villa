# Booking Settings Defaults

Singleton `_id: "default"` via `getDefaultBookingSettings()` / `initializeBookingSettings()`.

| Setting | Default | Notes |
|---------|---------|-------|
| confirmationMode | `manual` | Legacy |
| pendingHoldEnabled | `true` | Holds consume inventory |
| pendingHoldDurationHours | `null` | No expiry until configured |
| autoExpirePending | `false` | |
| multiRoomEnabled | `true` | Foundation flag |
| entireVillaEnabled | `false` | Until mapping approved |
| minStayNights / maxStayNights | 1 / 30 | Legacy max |
| propertyTimezone | `Asia/Colombo` | Date keys remain UTC YYYY-MM-DD |
| checkInTime / checkOutTime | `null` | Not invented |
| baseCurrency | `USD` | |
| supportedCurrencies | USD, LKR | |
| exchangeRates | `[]` | Manual; none invented |
| paymentMethods | pay_at_property, bank_transfer | |
| deposit/tax/service | disabled / null | |
| physicalMappingApproved | `false` | |
| inventoryMigrationReconciled | `false` | |
| featureFlags.inventoryV2Ready | `false` | |

Safe read returns defaults when document missing (no automatic prod write).