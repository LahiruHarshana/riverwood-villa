import { DomainError } from "@/lib/domain/errors";
import type { BookingSource } from "@/lib/domain/reservations/types";

export const MANUAL_BOOKING_SOURCES = [
  "website",
  "direct_website",
  "booking_com",
  "airbnb",
  "agoda",
  "expedia",
  "whatsapp",
  "telephone",
  "walk_in",
  "travel_agent",
  "other",
] as const;

export type ManualBookingSource = (typeof MANUAL_BOOKING_SOURCES)[number];

export const MANUAL_BOOKING_SOURCE_LABELS: Record<ManualBookingSource, string> = {
  website: "Direct website",
  direct_website: "Direct website",
  booking_com: "Booking.com",
  airbnb: "Airbnb",
  agoda: "Agoda",
  expedia: "Expedia",
  whatsapp: "WhatsApp",
  telephone: "Telephone",
  walk_in: "Walk-in",
  travel_agent: "Travel agent",
  other: "Other",
};

export const MANUAL_PAYMENT_METHODS = ["pay_at_property", "pay_at_hotel", "bank_transfer"] as const;

export type ManualPriceDecision = "use_quoted_price" | "record_staff_adjustment";

export function isManualBookingSource(value: string): value is ManualBookingSource {
  return (MANUAL_BOOKING_SOURCES as readonly string[]).includes(value);
}

export function normalizeManualSource(value: string): BookingSource | "direct_website" {
  if (value === "direct_website") return "website";
  if (!isManualBookingSource(value)) {
    throw new DomainError("VALIDATION_ERROR", "Unknown booking source.");
  }
  return value;
}

export function assertLegacyCreateSupported(input: {
  inventoryV2Enabled: boolean;
  bookingMode: "rooms" | "entire_villa";
  items: Array<{ quantity: number }>;
}) {
  if (input.inventoryV2Enabled) return;
  if (input.bookingMode === "entire_villa") {
    throw new DomainError(
      "FEATURE_DISABLED",
      "Entire-villa bookings cannot be created while Inventory V2 is disabled. Legacy inventory can allocate only one room type."
    );
  }
  const quantity = input.items.reduce((sum, item) => sum + item.quantity, 0);
  if (input.items.length !== 1 || quantity !== 1) {
    throw new DomainError(
      "FEATURE_DISABLED",
      "Multi-room bookings cannot be created while Inventory V2 is disabled. Legacy inventory can allocate only one room."
    );
  }
}

export function applyPriceDecision(input: {
  quotedTotal: number;
  priceDecision: ManualPriceDecision;
  adjustedTotal?: number;
  adjustmentReason?: string;
}) {
  if (input.priceDecision === "use_quoted_price") {
    return {
      total: input.quotedTotal,
      adjustment: null as null | { originalTotal: number; adjustedTotal: number; reason: string },
    };
  }
  if (typeof input.adjustedTotal !== "number" || !Number.isFinite(input.adjustedTotal) || input.adjustedTotal < 0) {
    throw new DomainError("VALIDATION_ERROR", "A staff-adjusted total is required.");
  }
  const reason = input.adjustmentReason?.trim();
  if (!reason) {
    throw new DomainError("VALIDATION_ERROR", "A staff adjustment reason is required.");
  }
  return {
    total: input.adjustedTotal,
    adjustment: {
      originalTotal: input.quotedTotal,
      adjustedTotal: input.adjustedTotal,
      reason,
    },
  };
}

export function quotedRoomTotal(pricePerNight: number, nights: number, quantity = 1) {
  if (!Number.isFinite(pricePerNight) || pricePerNight < 0) {
    throw new DomainError("VALIDATION_ERROR", "Room price is not recorded.");
  }
  return pricePerNight * nights * quantity;
}
