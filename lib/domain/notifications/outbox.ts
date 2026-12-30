export const NOTIFICATION_EVENTS = [
  "booking_request",
  "staff_confirmation",
  "cancellation_or_decline",
  "payment_recorded",
  "pre_arrival",
] as const;

export const NOTIFICATION_CHANNELS = ["email", "whatsapp"] as const;
export const NOTIFICATION_STATUSES = ["queued", "sent", "failed", "delivery_unknown"] as const;

export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const MAX_NOTIFICATION_ATTEMPTS = 3;

export function notificationStatusLabel(status: NotificationStatus): string {
  if (status === "queued") return "Queued";
  if (status === "sent") return "Sent — provider accepted the request. Guest receipt is not confirmed.";
  if (status === "failed") return "Failed";
  return "Delivery unknown";
}

export function canRetryNotification(status: NotificationStatus, attempts: number): boolean {
  return (status === "failed" || status === "delivery_unknown") && attempts < MAX_NOTIFICATION_ATTEMPTS;
}

export function safeProviderError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Provider request failed.";
  return message
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
    .replace(/api[_-]?key[=:]\s*\S+/gi, "api_key=[redacted]")
    .slice(0, 180);
}
