import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import {
  LEGACY_PUBLIC_STAY_LIMITS,
  type BookingSettingsDocument,
} from "@/lib/domain/settings/types";

export type PolicyConfigurationState = "configured" | "unconfigured" | "legacy_default";

export type PolicyStatusRow = {
  key: string;
  label: string;
  state: PolicyConfigurationState;
  savedValue: string;
  appliesTo: string;
  publicActive: boolean;
};

function recorded(value: string | number | null | undefined): boolean {
  return value !== null && value !== undefined && value !== "";
}

export function describeSavedSettings(settings: BookingSettingsDocument): PolicyStatusRow[] {
  const publicPolicyActive = settings.activation.publicBookingPolicyEnabled;
  return [
    {
      key: "confirmationMode",
      label: "Confirmation mode",
      state: "configured",
      savedValue: settings.confirmationMode,
      appliesTo: settings.activation.automaticConfirmationActivated
        ? "New admin and public bookings"
        : "Saved only. Public and admin creates stay manual/pending in this phase.",
      publicActive: settings.activation.automaticConfirmationActivated && settings.confirmationMode === "automatic",
    },
    {
      key: "pendingHold",
      label: "Pending hold",
      state: settings.pendingHoldDurationHours == null ? "legacy_default" : "configured",
      savedValue:
        settings.pendingHoldDurationHours == null
          ? "No expiry (legacy)"
          : `${settings.pendingHoldDurationHours} hour hold${settings.autoExpirePending ? ", auto-expire saved" : ""}`,
      appliesTo: "Admin reservation holds. Existing holds are not rewritten.",
      publicActive: false,
    },
    {
      key: "times",
      label: "Check-in / check-out",
      state: recorded(settings.checkInTime) && recorded(settings.checkOutTime) ? "configured" : "unconfigured",
      savedValue:
        recorded(settings.checkInTime) && recorded(settings.checkOutTime)
          ? `${settings.checkInTime} / ${settings.checkOutTime} ${settings.propertyTimezone}`
          : "Not recorded",
      appliesTo: "Admin display and later guest communications.",
      publicActive: false,
    },
    {
      key: "occupancy",
      label: "Adult, child and infant rules",
      state:
        settings.adultAgeMin != null || settings.childPolicy.childAgeMax != null || settings.childPolicy.infantAgeMax != null
          ? "configured"
          : "unconfigured",
      savedValue: `Adult min ${settings.adultAgeMin ?? "unset"}; child max ${settings.childPolicy.childAgeMax ?? "unset"}; infant max ${settings.childPolicy.infantAgeMax ?? "unset"}`,
      appliesTo: "Admin occupancy preview. Public guest counts stay on the legacy form.",
      publicActive: false,
    },
    {
      key: "stay",
      label: "Stay length",
      state: "configured",
      savedValue: `${settings.minStayNights}–${settings.maxStayNights} nights`,
      appliesTo: publicPolicyActive
        ? "Admin and public booking"
        : `Admin calendars and manual booking. Public booking stays at ${LEGACY_PUBLIC_STAY_LIMITS.minStayNights}–${LEGACY_PUBLIC_STAY_LIMITS.maxStayNights} nights.`,
      publicActive: publicPolicyActive,
    },
    {
      key: "bookingModes",
      label: "Room and villa options",
      state: "configured",
      savedValue: `Multi-room ${settings.multiRoomEnabled ? "on" : "off"}; entire villa ${settings.entireVillaEnabled ? "on" : "off"}`,
      appliesTo: isInventoryV2Enabled()
        ? "Admin V2 allocation"
        : "Saved only. Multi-room and villa creates stay blocked while Inventory V2 is off.",
      publicActive: false,
    },
    {
      key: "payments",
      label: "Payment methods",
      state: "configured",
      savedValue: settings.paymentMethods.join(", "),
      appliesTo: "Admin manual booking. Public form still uses pay at property and bank transfer.",
      publicActive: false,
    },
    {
      key: "currency",
      label: "Currency and FX",
      state: settings.exchangeRates.length ? "configured" : "unconfigured",
      savedValue: `${settings.baseCurrency}; display ${settings.supportedCurrencies.join("/")}; ${settings.exchangeRates.length} approved rate(s)`,
      appliesTo: "Admin quotes. Missing FX blocks non-base quotes.",
      publicActive: false,
    },
    {
      key: "taxes",
      label: "Taxes and service charges",
      state: settings.taxPercent == null && settings.serviceChargePercent == null ? "unconfigured" : "configured",
      savedValue: `Tax ${settings.taxPercent ?? "unset"}; service ${settings.serviceChargePercent ?? "unset"}`,
      appliesTo: "New admin quotes only. Historical totals stay unchanged.",
      publicActive: false,
    },
    {
      key: "deposit",
      label: "Deposit",
      state: settings.depositEnabled ? "configured" : "unconfigured",
      savedValue: settings.depositEnabled ? `${settings.depositPercent}%` : "Not required",
      appliesTo: "Saved policy. Deposit collection is not activated for public booking.",
      publicActive: false,
    },
    {
      key: "cancellation",
      label: "Cancellation and no-show",
      state:
        recorded(settings.cancellationPolicy.summary) || settings.cancellationPolicy.penaltyPercent != null
          ? "configured"
          : "unconfigured",
      savedValue: settings.cancellationPolicy.summary || "Not recorded",
      appliesTo: "Saved policy. Public cancellation rules stay unchanged.",
      publicActive: false,
    },
    {
      key: "notifications",
      label: "Notifications",
      state: "configured",
      savedValue: `Guest create email ${settings.notifications.emailGuestOnCreate ? "on" : "off"}`,
      appliesTo: "Saved preferences. Public booking still uses the current notification path.",
      publicActive: false,
    },
  ];
}

export function effectivePublicBookingPolicy(settings: BookingSettingsDocument) {
  const publicEnabled = settings.activation.publicBookingPolicyEnabled;
  return {
    confirmationMode: "manual" as const,
    automaticConfirmationActivated: false,
    minStayNights: publicEnabled ? settings.minStayNights : LEGACY_PUBLIC_STAY_LIMITS.minStayNights,
    maxStayNights: publicEnabled ? settings.maxStayNights : LEGACY_PUBLIC_STAY_LIMITS.maxStayNights,
    inventoryAuthority: isInventoryV2Enabled() ? "inventoryNights" : "roomBlocks",
    publicRatePlansActivated: false,
    paymentMethods: ["pay_at_hotel", "bank_transfer"] as const,
    source: publicEnabled ? "bookingSettings" : "legacy_public_booking",
  };
}

export function effectiveAdminConfirmationMode(settings: BookingSettingsDocument) {
  if (settings.confirmationMode === "automatic" && settings.activation.automaticConfirmationActivated) {
    return "automatic" as const;
  }
  return "manual" as const;
}

export function previewBookingSettings(settings: BookingSettingsDocument) {
  const publicPolicy = effectivePublicBookingPolicy(settings);
  const missing: string[] = [];
  if (settings.checkInTime == null || settings.checkOutTime == null) missing.push("Check-in and check-out times are not recorded.");
  if (settings.childPolicy.childAgeMax == null || settings.childPolicy.infantAgeMax == null) {
    missing.push("Child and infant age bands are not recorded.");
  }
  if (settings.depositEnabled && settings.depositPercent == null) missing.push("Deposit percent is missing.");
  if (!settings.depositEnabled) missing.push("Deposit policy is not configured.");
  if (!settings.cancellationPolicy.summary && settings.cancellationPolicy.penaltyPercent == null) {
    missing.push("Cancellation policy is not recorded.");
  }
  if (settings.supportedCurrencies.includes("LKR") && settings.baseCurrency === "USD") {
    const hasFx = settings.exchangeRates.some((rate) => rate.from === "USD" && rate.to === "LKR" && Number(rate.rate) > 0);
    if (!hasFx) missing.push("Approved USD to LKR rate is missing.");
  }
  if (!isInventoryV2Enabled()) missing.push("Inventory V2 is disabled, so entire-villa allocation is unavailable.");
  if (!settings.entireVillaEnabled) missing.push("Entire-villa booking is saved as disabled.");

  const holdDeadline =
    settings.pendingHoldEnabled && settings.pendingHoldDurationHours != null
      ? `${settings.pendingHoldDurationHours} hours after create`
      : "No hold expiry. Legacy pending requests stay open.";

  return {
    createdBooking: false,
    createdAllocation: false,
    createdPayment: false,
    createdNotification: false,
    missing,
    publicPolicy,
    scenarios: [
      {
        id: "individual_room",
        title: "Normal individual-room request",
        result: `A new public request would remain pending. Saved confirmation mode is ${settings.confirmationMode}. Admin stay limits are ${settings.minStayNights}–${settings.maxStayNights} nights.`,
      },
      {
        id: "pending_hold",
        title: "Pending request reaching its hold deadline",
        result: holdDeadline,
      },
      {
        id: "child_occupancy",
        title: "Child occupancy example",
        result:
          settings.childPolicy.childAgeMax == null
            ? "A child aged 8 cannot be classified until the child age maximum is recorded. Children currently count toward max guests."
            : `A guest aged 8 is treated as a ${8 <= settings.childPolicy.childAgeMax ? "child" : "adult"}.`,
      },
      {
        id: "deposit_cancellation",
        title: "Deposit and cancellation example",
        result: settings.depositEnabled
          ? `A new booking would record a ${settings.depositPercent}% deposit. Cancellation: ${settings.cancellationPolicy.summary || "penalty " + (settings.cancellationPolicy.penaltyPercent ?? "unset")}.`
          : "No deposit would be required. Cancellation terms are not enforced until recorded.",
      },
      {
        id: "entire_villa",
        title: "Entire-villa request",
        result: isInventoryV2Enabled() && settings.entireVillaEnabled
          ? "An entire-villa request could be quoted against included units."
          : "Entire-villa requests stay unavailable while Inventory V2 is off or villa booking is disabled.",
      },
    ],
  };
}

export function redactSettingsChange(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => redactSettingsChange(item));
  if (!value || typeof value !== "object") return value;
  const entries = Object.entries(value as Record<string, unknown>).map(([key, nested]) => {
    if (key === "accountNumber" && typeof nested === "string" && nested) {
      return [key, `••••${nested.slice(-4)}`];
    }
    return [key, redactSettingsChange(nested)];
  });
  return Object.fromEntries(entries);
}

export function diffSettings(
  previous: BookingSettingsDocument,
  next: BookingSettingsDocument
): Array<{ field: string; from: unknown; to: unknown }> {
  const keys = [
    "confirmationMode",
    "pendingHoldEnabled",
    "pendingHoldDurationHours",
    "pendingHoldExtendable",
    "autoExpirePending",
    "multiRoomEnabled",
    "entireVillaEnabled",
    "minStayNights",
    "maxStayNights",
    "allowSameDayBooking",
    "reservationLeadTimeHours",
    "checkInTime",
    "checkOutTime",
    "adultAgeMin",
    "baseCurrency",
    "supportedCurrencies",
    "exchangeRates",
    "paymentMethods",
    "depositEnabled",
    "depositPercent",
    "taxPercent",
    "serviceChargePercent",
    "childPolicy",
    "cancellationPolicy",
    "noShowPolicy",
    "bankTransfer",
    "notifications",
  ] as const;

  return keys
    .filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(next[key]))
    .map((key) => ({
      field: key,
      from: redactSettingsChange(previous[key]),
      to: redactSettingsChange(next[key]),
    }));
}
