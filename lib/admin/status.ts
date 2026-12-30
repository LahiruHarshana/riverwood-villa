export type ReservationStatus =
  | "pending"
  | "confirmed"
  | "declined"
  | "expired"
  | "cancelled"
  | "checked_in"
  | "checked_out"
  | "no_show";

export type PaymentStatus = "unpaid" | "partially_paid" | "paid" | "partially_refunded" | "refunded";

export type RoomPublicationStatus = "draft" | "published" | "unpublished" | "archived" | "active" | "inactive";

const reservationLabels: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  declined: "Declined",
  expired: "Expired",
  cancelled: "Cancelled",
  checked_in: "Checked in",
  checked_out: "Checked out",
  no_show: "No-show",
};

const paymentLabels: Record<PaymentStatus, string> = {
  unpaid: "Unpaid",
  partially_paid: "Partially paid",
  paid: "Paid",
  partially_refunded: "Partially refunded",
  refunded: "Refunded",
};

export function reservationStatusLabel(status: string): string {
  return reservationLabels[status] ?? status.charAt(0).toUpperCase() + status.slice(1);
}

export function paymentStatusLabel(status: PaymentStatus): string {
  return paymentLabels[status];
}

export function reservationStatusVariant(status: string): string {
  switch (status) {
    case "pending":
      return "warning";
    case "confirmed":
      return "success";
    case "declined":
      return "danger-muted";
    case "expired":
      return "neutral";
    case "cancelled":
      return "danger";
    case "checked_in":
      return "info";
    case "checked_out":
      return "slate";
    case "no_show":
      return "orange";
    default:
      return "neutral";
  }
}

export function roomPublicationFromRoom(room: { isAvailable: boolean; status?: string }): RoomPublicationStatus {
  if (room.status === "draft" || room.status === "archived" || room.status === "unpublished") {
    return room.status as RoomPublicationStatus;
  }
  if (room.status === "inactive" || room.isAvailable === false) return "unpublished";
  return room.status === "published" ? "published" : "published";
}