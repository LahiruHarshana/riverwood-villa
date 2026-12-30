import { ObjectId, type Db } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import {
  canRetryNotification,
  MAX_NOTIFICATION_ATTEMPTS,
  notificationStatusLabel,
  type NotificationChannel,
  type NotificationEvent,
  type NotificationStatus,
} from "@/lib/domain/notifications/outbox";
import { guestEmailOf, guestNameOf, guestPhoneOf, recordedText, type StoredBooking } from "@/lib/domain/reservations/compatibility";
import { getBookingSettings } from "@/lib/services/booking-settings";
import {
  isEmailProviderConfigured,
  isFakeNotificationProvider,
  isWhatsAppCloudConfigured,
  sendEmailNotification,
  sendWhatsAppNotification,
} from "@/lib/services/notification-providers";
import { retryNotificationSchema } from "@/lib/validation/payments";

type OutboxDocument = {
  _id: ObjectId;
  bookingId: ObjectId;
  event: NotificationEvent;
  channel: NotificationChannel;
  template: string;
  status: NotificationStatus;
  attempts: number;
  maxAttempts: number;
  providerId: string | null;
  providerStatusCode: number | null;
  errorSummary: string | null;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
  lastAttemptAt: Date | null;
};

function serialize(doc: OutboxDocument) {
  return {
    id: doc._id.toString(),
    bookingId: doc.bookingId.toString(),
    event: doc.event,
    channel: doc.channel,
    template: doc.template,
    status: doc.status,
    statusLabel: notificationStatusLabel(doc.status),
    attempts: doc.attempts,
    maxAttempts: doc.maxAttempts,
    providerId: doc.providerId,
    providerStatusCode: doc.providerStatusCode,
    errorSummary: doc.errorSummary,
    retryAvailable: canRetryNotification(doc.status, doc.attempts),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    lastAttemptAt: doc.lastAttemptAt ? doc.lastAttemptAt.toISOString() : null,
    manualWhatsApp: false,
  };
}

function channelsForEvent(
  event: NotificationEvent,
  settings: Awaited<ReturnType<typeof getBookingSettings>>
): Array<{ channel: NotificationChannel; template: string }> {
  const fake = isFakeNotificationProvider();
  const emailReady = fake || isEmailProviderConfigured();
  const whatsappCloudReady = fake || isWhatsAppCloudConfigured();

  const channels: Array<{ channel: NotificationChannel; template: string }> = [];
  if (event === "booking_request") {
    if (emailReady && settings.notifications.emailGuestOnCreate) {
      channels.push({ channel: "email", template: "guest_booking_request" });
    }
    if (whatsappCloudReady && settings.notifications.whatsappAdminOnCreate) {
      channels.push({ channel: "whatsapp", template: "admin_booking_request" });
    }
  }
  if (emailReady && event === "staff_confirmation" && settings.notifications.emailGuestOnConfirm) {
    channels.push({ channel: "email", template: "guest_confirmation" });
  }
  if (emailReady && event === "cancellation_or_decline" && settings.notifications.emailGuestOnCancel) {
    channels.push({ channel: "email", template: "guest_cancellation" });
  }
  // Payment-recorded and pre-arrival stay unsent until the owner records a dedicated setting.
  return channels;
}

async function loadBooking(db: Db, bookingId: ObjectId): Promise<StoredBooking> {
  const booking = (await db.collection(COLLECTION_NAMES.bookings).findOne({ _id: bookingId })) as StoredBooking | null;
  if (!booking) throw new DomainError("NOT_FOUND", "Reservation was not found.");
  return booking;
}

function renderTemplate(template: string, booking: StoredBooking): { subject: string; html: string; text: string; toEmail: string | null; toPhone: string | null } {
  const name = guestNameOf(booking) || "Guest";
  const room = recordedText(booking.roomName) || "Room";
  const reference = recordedText(booking.bookingReference) || booking._id.toString();
  const subject =
    template === "guest_confirmation"
      ? "Riverwood Villa reservation confirmed"
      : template === "guest_cancellation"
        ? "Riverwood Villa reservation update"
        : template === "guest_payment_recorded"
          ? "Riverwood Villa payment recorded"
          : "Riverwood Villa booking request received";
  const text = `${subject}. Reference ${reference}. ${room}.`;
  return {
    subject,
    html: `<p>${subject}</p><p>Hello ${name}.</p><p>Reference ${reference}.</p>`,
    text: `${text} Guest ${name}.`,
    toEmail: guestEmailOf(booking),
    toPhone: template === "admin_booking_request" ? process.env.WHATSAPP_ADMIN_PHONE || null : guestPhoneOf(booking),
  };
}

export async function enqueueNotificationEvent(
  db: Db,
  bookingId: string,
  event: NotificationEvent
): Promise<void> {
  if (!ObjectId.isValid(bookingId)) return;
  const settings = await getBookingSettings(db);
  const channels = channelsForEvent(event, settings);
  const now = new Date();
  for (const item of channels) {
    const idempotencyKey = `${bookingId}:${event}:${item.channel}:${item.template}`;
    try {
      await db.collection(COLLECTION_NAMES.notificationOutbox).insertOne({
        bookingId: new ObjectId(bookingId),
        event,
        channel: item.channel,
        template: item.template,
        status: "queued",
        attempts: 0,
        maxAttempts: MAX_NOTIFICATION_ATTEMPTS,
        providerId: null,
        providerStatusCode: null,
        errorSummary: null,
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        lastAttemptAt: null,
      });
    } catch {
      // Duplicate intent is ignored so retries and repeated hooks stay idempotent.
    }
  }
}

export async function processNotificationOutbox(db: Db, bookingId?: string): Promise<void> {
  const filter: Record<string, unknown> = { status: "queued", attempts: { $lt: MAX_NOTIFICATION_ATTEMPTS } };
  if (bookingId && ObjectId.isValid(bookingId)) filter.bookingId = new ObjectId(bookingId);
  const rows = (await db.collection(COLLECTION_NAMES.notificationOutbox).find(filter).limit(20).toArray()) as OutboxDocument[];
  for (const row of rows) {
    await deliverOutboxRow(db, row);
  }
}

async function deliverOutboxRow(db: Db, row: OutboxDocument) {
  const booking = await loadBooking(db, row.bookingId);
  const rendered = renderTemplate(row.template, booking);
  const attempt = row.attempts + 1;
  let result;
  if (row.channel === "email") {
    if (!rendered.toEmail) {
      result = { ok: false, accepted: false, providerId: null, statusCode: null, errorSummary: "Guest email is not recorded." };
    } else {
      result = await sendEmailNotification({ to: rendered.toEmail, subject: rendered.subject, html: rendered.html });
    }
  } else if (!rendered.toPhone) {
    result = { ok: false, accepted: false, providerId: null, statusCode: null, errorSummary: "WhatsApp destination is not recorded." };
  } else {
    result = await sendWhatsAppNotification({ to: rendered.toPhone, body: rendered.text });
  }

  const status: NotificationStatus = result.accepted ? "sent" : result.unknown ? "delivery_unknown" : "failed";
  await db.collection(COLLECTION_NAMES.notificationOutbox).updateOne(
    { _id: row._id },
    {
      $set: {
        status,
        attempts: attempt,
        providerId: result.providerId,
        providerStatusCode: result.statusCode,
        errorSummary: result.errorSummary,
        updatedAt: new Date(),
        lastAttemptAt: new Date(),
      },
    }
  );
}

export async function listBookingNotifications(db: Db, bookingId: string) {
  if (!ObjectId.isValid(bookingId)) throw new DomainError("VALIDATION_ERROR", "Invalid reservation id.");
  const rows = (await db
    .collection(COLLECTION_NAMES.notificationOutbox)
    .find({ bookingId: new ObjectId(bookingId) })
    .sort({ createdAt: -1 })
    .toArray()) as OutboxDocument[];
  return rows.map(serialize);
}

export async function retryNotification(db: Db, id: string, raw: unknown) {
  retryNotificationSchema.parse(raw);
  if (!ObjectId.isValid(id)) throw new DomainError("VALIDATION_ERROR", "Invalid notification id.");
  const row = (await db.collection(COLLECTION_NAMES.notificationOutbox).findOne({ _id: new ObjectId(id) })) as OutboxDocument | null;
  if (!row) throw new DomainError("NOT_FOUND", "Notification was not found.");
  if (!canRetryNotification(row.status, row.attempts)) {
    throw new DomainError("VALIDATION_ERROR", "This notification cannot be retried.");
  }
  await deliverOutboxRow(db, row);
  const updated = (await db.collection(COLLECTION_NAMES.notificationOutbox).findOne({ _id: row._id })) as OutboxDocument;
  return serialize(updated);
}

export async function enqueueAndProcess(db: Db, bookingId: string, event: NotificationEvent) {
  try {
    await enqueueNotificationEvent(db, bookingId, event);
    await processNotificationOutbox(db, bookingId);
  } catch {
    // Reservation and payment commits must survive provider or outbox failures.
  }
}
