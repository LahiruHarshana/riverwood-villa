import { z } from "zod";
import { DomainError } from "@/lib/domain/errors";

const timeKey = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour HH:MM time.")
  .nullable();

const optionalText = z.string().trim().max(500).nullable();
const optionalPercent = z.number().min(0).max(100).nullable();

export const bookingSettingsSchema = z
  .object({
    confirmationMode: z.enum(["manual", "automatic"]),
    pendingHoldEnabled: z.boolean(),
    pendingHoldDurationHours: z.number().int().positive().nullable(),
    pendingHoldExtendable: z.boolean(),
    autoExpirePending: z.boolean(),
    multiRoomEnabled: z.boolean(),
    entireVillaEnabled: z.boolean(),
    minStayNights: z.number().int().min(1),
    maxStayNights: z.number().int().min(1).max(365),
    allowSameDayBooking: z.boolean(),
    reservationLeadTimeHours: z.number().int().min(0),
    propertyTimezone: z.literal("Asia/Colombo"),
    checkInTime: timeKey,
    checkOutTime: timeKey,
    adultAgeMin: z.number().int().min(0).max(120).nullable().default(null),
    baseCurrency: z.enum(["USD", "LKR"]),
    supportedCurrencies: z.array(z.enum(["USD", "LKR"])).min(1),
    exchangeRates: z.array(
      z.object({
        from: z.enum(["USD", "LKR"]),
        to: z.enum(["USD", "LKR"]),
        rate: z.string().min(1),
        updatedAt: z.string().min(1),
      })
    ),
    paymentMethods: z.array(z.enum(["pay_at_property", "bank_transfer"])).min(1),
    depositEnabled: z.boolean(),
    depositPercent: optionalPercent,
    taxPercent: optionalPercent,
    serviceChargePercent: optionalPercent,
    childPolicy: z.object({
      childAgeMax: z.number().int().min(0).max(120).nullable(),
      infantAgeMax: z.number().int().min(0).max(120).nullable(),
      childrenCountTowardMaxGuests: z.boolean(),
      infantsCountTowardMaxGuests: z.boolean().default(false),
    }),
    cancellationPolicy: z
      .object({
        summary: optionalText,
        freeCancelHours: z.number().int().min(0).nullable(),
        penaltyPercent: optionalPercent,
      })
      .default({ summary: null, freeCancelHours: null, penaltyPercent: null }),
    noShowPolicy: z
      .object({
        summary: optionalText,
        penaltyPercent: optionalPercent,
      })
      .default({ summary: null, penaltyPercent: null }),
    bankTransfer: z
      .object({
        bankName: optionalText,
        accountName: optionalText,
        accountNumber: z.string().trim().max(64).nullable(),
        branch: optionalText,
        instructions: z.string().trim().max(2000).nullable(),
      })
      .default({
        bankName: null,
        accountName: null,
        accountNumber: null,
        branch: null,
        instructions: null,
      }),
    notifications: z
      .object({
        emailGuestOnCreate: z.boolean(),
        emailGuestOnConfirm: z.boolean(),
        emailGuestOnCancel: z.boolean(),
        whatsappAdminOnCreate: z.boolean(),
      })
      .default({
        emailGuestOnCreate: true,
        emailGuestOnConfirm: true,
        emailGuestOnCancel: true,
        whatsappAdminOnCreate: true,
      }),
    physicalMappingApproved: z.boolean(),
    physicalMappingApprovedAt: z.coerce.date().nullable().optional().default(null),
    physicalMappingApprovedBy: z.string().nullable().optional().default(null),
    inventoryMigrationReconciled: z.boolean(),
    featureFlags: z.object({
      inventoryV2Ready: z.boolean(),
    }),
    activation: z
      .object({
        publicBookingPolicyEnabled: z.boolean(),
        automaticConfirmationActivated: z.boolean(),
        publicRatePlansActivated: z.boolean(),
      })
      .default({
        publicBookingPolicyEnabled: false,
        automaticConfirmationActivated: false,
        publicRatePlansActivated: false,
      }),
    version: z.number().int().min(0).default(0),
    schemaVersion: z.number().int().min(1).default(2),
  })
  .superRefine((value, ctx) => {
    if (value.minStayNights > value.maxStayNights) {
      ctx.addIssue({
        code: "custom",
        path: ["minStayNights"],
        message: "Minimum stay cannot exceed maximum stay.",
      });
    }
    if (value.autoExpirePending && (!value.pendingHoldEnabled || value.pendingHoldDurationHours == null)) {
      ctx.addIssue({
        code: "custom",
        path: ["autoExpirePending"],
        message: "Automatic hold expiry requires pending holds and a hold duration.",
      });
    }
    if (value.depositEnabled && value.depositPercent == null) {
      ctx.addIssue({
        code: "custom",
        path: ["depositPercent"],
        message: "Enabled deposits require a recorded deposit percent.",
      });
    }
    if (!value.depositEnabled && value.depositPercent != null) {
      ctx.addIssue({
        code: "custom",
        path: ["depositPercent"],
        message: "Leave deposit percent unset until deposits are enabled.",
      });
    }
    const { infantAgeMax, childAgeMax } = value.childPolicy;
    if (infantAgeMax != null && childAgeMax != null && infantAgeMax >= childAgeMax) {
      ctx.addIssue({
        code: "custom",
        path: ["childPolicy", "infantAgeMax"],
        message: "Infant age must be below the child age maximum.",
      });
    }
    if (value.adultAgeMin != null && childAgeMax != null && value.adultAgeMin <= childAgeMax) {
      ctx.addIssue({
        code: "custom",
        path: ["adultAgeMin"],
        message: "Adult minimum age must be above the child age maximum.",
      });
    }
    if (!value.supportedCurrencies.includes(value.baseCurrency)) {
      ctx.addIssue({
        code: "custom",
        path: ["supportedCurrencies"],
        message: "Supported currencies must include the base currency.",
      });
    }
    for (const [index, rate] of value.exchangeRates.entries()) {
      if (rate.from === rate.to) {
        ctx.addIssue({
          code: "custom",
          path: ["exchangeRates", index],
          message: "Exchange rates must convert between two different currencies.",
        });
      }
      const numeric = Number(rate.rate);
      if (!Number.isFinite(numeric) || numeric <= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["exchangeRates", index, "rate"],
          message: "Exchange rates must be greater than zero.",
        });
      }
    }
  });

export const bookingSettingsSaveSchema = z.object({
  expectedVersion: z.number().int().min(0),
  confirm: z.literal(true),
  settings: bookingSettingsSchema,
});

export const bookingSettingsPreviewSchema = z.object({
  settings: bookingSettingsSchema,
});

export type BookingSettingsInput = z.infer<typeof bookingSettingsSchema>;

export function parseBookingSettings(input: unknown): BookingSettingsInput {
  const parsed = bookingSettingsSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", parsed.error.issues[0]?.message || "Invalid booking settings.", {
      details: parsed.error.issues,
    });
  }
  return parsed.data;
}
