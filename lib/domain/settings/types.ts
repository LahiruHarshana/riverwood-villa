import type { SupportedCurrency } from "@/lib/domain/money/types";
import type { ConfirmationMode } from "@/lib/domain/reservations/types";

export type PaymentMethodSetting = "pay_at_property" | "bank_transfer";

export type ExchangeRateSetting = {
  from: SupportedCurrency;
  to: SupportedCurrency;
  rate: string;
  updatedAt: string;
};

export type CancellationPolicySetting = {
  summary: string | null;
  freeCancelHours: number | null;
  penaltyPercent: number | null;
};

export type NoShowPolicySetting = {
  summary: string | null;
  penaltyPercent: number | null;
};

export type BankTransferSetting = {
  bankName: string | null;
  accountName: string | null;
  accountNumber: string | null;
  branch: string | null;
  instructions: string | null;
};

export type NotificationPreferenceSetting = {
  emailGuestOnCreate: boolean;
  emailGuestOnConfirm: boolean;
  emailGuestOnCancel: boolean;
  whatsappAdminOnCreate: boolean;
};

export type BookingSettingsActivation = {
  publicBookingPolicyEnabled: boolean;
  automaticConfirmationActivated: boolean;
  publicRatePlansActivated: boolean;
};

export type BookingSettingsDocument = {
  _id: "default";
  confirmationMode: ConfirmationMode;
  pendingHoldEnabled: boolean;
  pendingHoldDurationHours: number | null;
  pendingHoldExtendable: boolean;
  autoExpirePending: boolean;
  multiRoomEnabled: boolean;
  entireVillaEnabled: boolean;
  minStayNights: number;
  maxStayNights: number;
  allowSameDayBooking: boolean;
  reservationLeadTimeHours: number;
  propertyTimezone: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  adultAgeMin: number | null;
  baseCurrency: SupportedCurrency;
  supportedCurrencies: SupportedCurrency[];
  exchangeRates: ExchangeRateSetting[];
  paymentMethods: PaymentMethodSetting[];
  depositEnabled: boolean;
  depositPercent: number | null;
  taxPercent: number | null;
  serviceChargePercent: number | null;
  childPolicy: {
    childAgeMax: number | null;
    infantAgeMax: number | null;
    childrenCountTowardMaxGuests: boolean;
    infantsCountTowardMaxGuests: boolean;
  };
  cancellationPolicy: CancellationPolicySetting;
  noShowPolicy: NoShowPolicySetting;
  bankTransfer: BankTransferSetting;
  notifications: NotificationPreferenceSetting;
  physicalMappingApproved: boolean;
  physicalMappingApprovedAt: Date | null;
  physicalMappingApprovedBy: string | null;
  inventoryMigrationReconciled: boolean;
  featureFlags: {
    inventoryV2Ready: boolean;
  };
  activation: BookingSettingsActivation;
  version: number;
  schemaVersion: number;
  createdAt: Date;
  updatedAt: Date;
};

export const LEGACY_BOOKING_SETTINGS_DEFAULTS: Omit<BookingSettingsDocument, "createdAt" | "updatedAt"> = {
  _id: "default",
  confirmationMode: "manual",
  pendingHoldEnabled: true,
  pendingHoldDurationHours: null,
  pendingHoldExtendable: true,
  autoExpirePending: false,
  multiRoomEnabled: true,
  entireVillaEnabled: false,
  minStayNights: 1,
  maxStayNights: 30,
  allowSameDayBooking: true,
  reservationLeadTimeHours: 0,
  propertyTimezone: "Asia/Colombo",
  checkInTime: null,
  checkOutTime: null,
  adultAgeMin: null,
  baseCurrency: "USD",
  supportedCurrencies: ["USD", "LKR"],
  exchangeRates: [],
  paymentMethods: ["pay_at_property", "bank_transfer"],
  depositEnabled: false,
  depositPercent: null,
  taxPercent: null,
  serviceChargePercent: null,
  childPolicy: {
    childAgeMax: null,
    infantAgeMax: null,
    childrenCountTowardMaxGuests: true,
    infantsCountTowardMaxGuests: false,
  },
  cancellationPolicy: {
    summary: null,
    freeCancelHours: null,
    penaltyPercent: null,
  },
  noShowPolicy: {
    summary: null,
    penaltyPercent: null,
  },
  bankTransfer: {
    bankName: null,
    accountName: null,
    accountNumber: null,
    branch: null,
    instructions: null,
  },
  notifications: {
    emailGuestOnCreate: true,
    emailGuestOnConfirm: true,
    emailGuestOnCancel: true,
    whatsappAdminOnCreate: true,
  },
  physicalMappingApproved: false,
  physicalMappingApprovedAt: null,
  physicalMappingApprovedBy: null,
  inventoryMigrationReconciled: false,
  featureFlags: {
    inventoryV2Ready: false,
  },
  activation: {
    publicBookingPolicyEnabled: false,
    automaticConfirmationActivated: false,
    publicRatePlansActivated: false,
  },
  version: 0,
  schemaVersion: 2,
};

export const LEGACY_PUBLIC_STAY_LIMITS = {
  minStayNights: 1,
  maxStayNights: 30,
} as const;
