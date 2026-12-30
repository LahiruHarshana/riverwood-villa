import { createHash } from "node:crypto";

export const PUBLIC_QUOTE_TTL_MS = 15 * 60 * 1000;

export type PublicQuoteFingerprint = {
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  infants: number;
  bookingMode: "rooms" | "entire_villa";
  roomId: string | null;
  quantity: number;
  items?: Array<{ roomTypeId: string; quantity: number }>;
  ratePlanId: string | null;
  currency: string;
  totalMinor: number;
  settingsVersion: number;
  inventoryAuthority: "roomBlocks" | "inventoryNights";
  nightly: Array<{ dateKey: string; amountMinor: number }>;
};

export function fingerprintPublicQuote(input: PublicQuoteFingerprint): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

export function isRatePlanPubliclySellable(input: {
  lifecycleStatus?: string;
  publicBookingEnabled?: boolean;
  publicRatePlanSalesEnabled: boolean;
}): boolean {
  return (
    input.publicRatePlanSalesEnabled &&
    input.publicBookingEnabled === true &&
    input.lifecycleStatus === "active"
  );
}

export function normalizePublicPaymentMethod(
  value: string | undefined
): "pay_at_hotel" | "bank_transfer" {
  if (value === "bank_transfer") return "bank_transfer";
  return "pay_at_hotel";
}

export function publicPaymentMethodLabel(value: "pay_at_hotel" | "bank_transfer"): string {
  return value === "bank_transfer" ? "Bank transfer" : "Pay at property";
}
