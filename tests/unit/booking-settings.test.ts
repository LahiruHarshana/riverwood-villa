import { describe, expect, it } from "vitest";
import { LEGACY_BOOKING_SETTINGS_DEFAULTS } from "@/lib/domain/settings/types";
import {
  describeSavedSettings,
  effectivePublicBookingPolicy,
  previewBookingSettings,
  redactSettingsChange,
} from "@/lib/domain/settings/policy";
import { parseBookingSettings } from "@/lib/validation/booking-settings";

const defaults = {
  ...LEGACY_BOOKING_SETTINGS_DEFAULTS,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("booking settings domain", () => {
  it("keeps legacy defaults and unset financial policies", () => {
    expect(defaults.confirmationMode).toBe("manual");
    expect(defaults.pendingHoldDurationHours).toBeNull();
    expect(defaults.taxPercent).toBeNull();
    expect(defaults.depositPercent).toBeNull();
    expect(defaults.checkInTime).toBeNull();
    expect(defaults.bankTransfer.accountNumber).toBeNull();
    expect(defaults.activation.automaticConfirmationActivated).toBe(false);
  });

  it("rejects contradictory stay, age, deposit and FX values", () => {
    expect(() => parseBookingSettings({ ...defaults, minStayNights: 10, maxStayNights: 3 })).toThrow(/Minimum stay/);
    expect(() =>
      parseBookingSettings({
        ...defaults,
        childPolicy: { ...defaults.childPolicy, infantAgeMax: 12, childAgeMax: 11 },
      })
    ).toThrow(/Infant age/);
    expect(() => parseBookingSettings({ ...defaults, depositEnabled: true, depositPercent: null })).toThrow(/deposit percent/);
    expect(() =>
      parseBookingSettings({
        ...defaults,
        exchangeRates: [{ from: "USD", to: "LKR", rate: "0", updatedAt: "2026-12-25T00:00:00.000Z" }],
      })
    ).toThrow(/greater than zero/);
    expect(() => parseBookingSettings({ ...defaults, checkInTime: "25:00" })).toThrow(/HH:MM/);
  });

  it("does not treat saved automatic confirmation as an active public rule", () => {
    const saved = { ...defaults, confirmationMode: "automatic" as const };
    expect(effectivePublicBookingPolicy(saved).confirmationMode).toBe("manual");
    expect(describeSavedSettings(saved).find((row) => row.key === "confirmationMode")?.publicActive).toBe(false);
  });

  it("previews representative requests without creating operational records", () => {
    const preview = previewBookingSettings(defaults);
    expect(preview.createdBooking).toBe(false);
    expect(preview.createdAllocation).toBe(false);
    expect(preview.createdPayment).toBe(false);
    expect(preview.createdNotification).toBe(false);
    expect(preview.scenarios.map((scenario) => scenario.id)).toEqual([
      "individual_room",
      "pending_hold",
      "child_occupancy",
      "deposit_cancellation",
      "entire_villa",
    ]);
    expect(preview.missing.some((item) => item.includes("USD to LKR"))).toBe(true);
  });

  it("redacts bank account numbers in change history", () => {
    expect(redactSettingsChange({ accountNumber: "1234567890" })).toEqual({ accountNumber: "••••7890" });
  });
});
