import type { ObjectId } from "mongodb";
import type { SupportedCurrency } from "@/lib/domain/money/types";

export type ReservationStatus =
  | "pending"
  | "confirmed"
  | "declined"
  | "expired"
  | "cancelled"
  | "checked_in"
  | "checked_out"
  | "no_show";

export type PaymentStatus =
  | "unpaid"
  | "partially_paid"
  | "paid"
  | "partially_refunded"
  | "refunded";

export type BookingMode = "rooms" | "entire_villa";

export type BookingSource =
  | "website"
  | "booking_com"
  | "airbnb"
  | "agoda"
  | "expedia"
  | "whatsapp"
  | "telephone"
  | "walk_in"
  | "travel_agent"
  | "other";

export type ConfirmationMode = "manual" | "automatic";

export type ReservationItemDocument = {
  _id: ObjectId;
  bookingId: ObjectId;
  roomTypeId: ObjectId;
  roomTypeName: string;
  quantity: number;
  assignedUnitIds: ObjectId[];
  guests: { adults: number; children: number; infants: number };
  ratePlanId?: ObjectId;
  ratePlanName?: string;
  nightlyBreakdown?: Array<{ dateKey: string; amountMinor: number; currency: string }>;
  lineSubtotalMinor?: number;
  status: "active" | "cancelled";
  createdAt: Date;
  updatedAt: Date;
};

export type ReservationEventDocument = {
  _id: ObjectId;
  bookingId: ObjectId;
  type: string;
  fromStatus?: ReservationStatus;
  toStatus?: ReservationStatus;
  actorUid?: string;
  payload?: Record<string, unknown>;
  createdAt: Date;
};

export type BookingDocumentV2Fields = {
  reference?: string;
  schemaVersion?: number;
  bookingMode?: BookingMode;
  villaConfigurationId?: ObjectId;
  villaConfigurationVersion?: number;
  inventoryVersion?: number;
  version?: number;
  source?: BookingSource | string;
  externalReference?: string;
  confirmationMode?: ConfirmationMode;
  holdExpiresAt?: Date;
  paymentStatus?: PaymentStatus | string;
  currency?: SupportedCurrency | string;
  pricingSnapshot?: Record<string, unknown>;
  guest?: {
    name: string;
    email: string;
    phone: string;
    adults?: number;
    children?: number;
    infants?: number;
  };
  internalNotes?: string;
  idempotencyKey?: string;
};
