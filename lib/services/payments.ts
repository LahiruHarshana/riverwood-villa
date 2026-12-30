import { MongoServerError, ObjectId, type ClientSession, type Db, type MongoClient } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import {
  assertLedgerCurrency,
  assertPaymentFitsLedger,
  depositDueMinor,
  quotedTotalMinorOf,
  summarizeLedger,
  type LedgerEntry,
  type PaymentKind,
} from "@/lib/domain/payments/ledger";
import { recordedText, type StoredBooking, type StoredPayment } from "@/lib/domain/reservations/compatibility";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { enqueueAndProcess } from "@/lib/services/notification-outbox";
import { recordPaymentSchema, reversePaymentSchema } from "@/lib/validation/payments";

type Actor = { uid: string };

function toObjectId(id: string): ObjectId {
  if (!ObjectId.isValid(id)) throw new DomainError("VALIDATION_ERROR", "Invalid reservation id.");
  return new ObjectId(id);
}

function normalizeMethod(method: string): "pay_at_property" | "bank_transfer" {
  return method === "bank_transfer" ? "bank_transfer" : "pay_at_property";
}

async function loadBooking(db: Db, id: string): Promise<StoredBooking> {
  const booking = (await db.collection(COLLECTION_NAMES.bookings).findOne({ _id: toObjectId(id) })) as StoredBooking | null;
  if (!booking) throw new DomainError("NOT_FOUND", "Reservation was not found.");
  return booking;
}

async function loadPayments(db: Db, bookingId: ObjectId, session?: ClientSession): Promise<StoredPayment[]> {
  return db
    .collection<StoredPayment>(COLLECTION_NAMES.payments)
    .find({ $or: [{ bookingId }, { bookingId: bookingId.toString() }] }, session ? { session } : {})
    .sort({ recordedAt: -1 })
    .toArray();
}

function toLedgerEntries(payments: StoredPayment[]): LedgerEntry[] {
  return payments.map((payment) => ({
    id: payment._id.toString(),
    kind: (recordedText(payment.kind) as PaymentKind) || "balance",
    amountMinor:
      typeof payment.amountMinor === "number"
        ? payment.amountMinor
        : typeof payment.amount === "number"
          ? Math.round(payment.amount * 100)
          : 0,
    currency: recordedText(payment.currency) || "USD",
    method: recordedText(payment.method),
    reference: recordedText(payment.reference),
    status: recordedText(payment.status),
    reversesPaymentId: recordedText(payment.reversesPaymentId),
    reversedByPaymentId: recordedText(payment.reversedByPaymentId),
  }));
}

function serializePayment(payment: StoredPayment) {
  return {
    id: payment._id.toString(),
    kind: recordedText(payment.kind) || "balance",
    amountMinor: typeof payment.amountMinor === "number" ? payment.amountMinor : null,
    amount: typeof payment.amount === "number" ? payment.amount : typeof payment.amountMinor === "number" ? payment.amountMinor / 100 : null,
    currency: recordedText(payment.currency),
    method: recordedText(payment.method),
    reference: recordedText(payment.reference),
    status: recordedText(payment.status) || "posted",
    note: recordedText(payment.note),
    reason: recordedText(payment.reason),
    actorUid: recordedText(payment.actorUid),
    paidAt: payment.paidAt instanceof Date ? payment.paidAt.toISOString() : recordedText(payment.paidAt),
    recordedAt: payment.recordedAt instanceof Date ? payment.recordedAt.toISOString() : recordedText(payment.recordedAt),
    reversesPaymentId: recordedText(payment.reversesPaymentId),
    reversedByPaymentId: recordedText(payment.reversedByPaymentId),
  };
}

export async function getPaymentLedger(db: Db, reservationId: string) {
  const booking = await loadBooking(db, reservationId);
  const payments = await loadPayments(db, booking._id);
  const settings = await getBookingSettings(db);
  const currency = recordedText(booking.currency);
  const quotedTotalMinor = quotedTotalMinorOf(typeof booking.total === "number" ? booking.total : null, currency);
  const summary = summarizeLedger({
    quotedTotalMinor,
    currency,
    entries: toLedgerEntries(payments),
    bookingPaymentStatus: recordedText(booking.paymentStatus),
  });
  const depositDue = depositDueMinor({
    quotedTotalMinor,
    depositEnabled: settings.depositEnabled,
    depositPercent: settings.depositPercent,
    paidMinor: summary.paidMinor,
  });

  return {
    quotedTotalMinor: summary.quotedTotalMinor,
    currency: summary.currency,
    paidMinor: summary.historicalUnknown ? null : summary.paidMinor,
    refundedMinor: summary.historicalUnknown ? null : summary.refundedMinor,
    balanceMinor: summary.historicalUnknown ? null : summary.balanceMinor,
    paymentState: summary.paymentState,
    paymentStateLabel: summary.historicalUnknown ? "Unknown" : summary.paymentState.replaceAll("_", " "),
    historicalUnknown: summary.historicalUnknown,
    depositDueMinor: depositDue,
    balanceDueMinor: summary.historicalUnknown ? null : summary.balanceMinor,
    depositPolicyConfigured: settings.depositEnabled && settings.depositPercent != null,
    entries: payments.map(serializePayment),
  };
}

export async function recordReservationPayment(
  client: MongoClient,
  db: Db,
  reservationId: string,
  raw: unknown,
  actor: Actor
) {
  const input = recordPaymentSchema.parse(raw);
  if (input.kind === "correction" && !input.reason) {
    throw new DomainError("VALIDATION_ERROR", "A correction requires a reason.");
  }
  if (input.kind === "refund" && !input.reason) {
    throw new DomainError("VALIDATION_ERROR", "A refund requires a reason.");
  }

  if (input.idempotencyKey) {
    const existing = await db.collection(COLLECTION_NAMES.payments).findOne({ idempotencyKey: input.idempotencyKey });
    if (existing) return getPaymentLedger(db, reservationId);
  }

  const booking = await loadBooking(db, reservationId);
  const bookingCurrency = recordedText(booking.currency) || "USD";
  assertLedgerCurrency(input.currency, bookingCurrency);
  const settings = await getBookingSettings(db);
  const method = normalizeMethod(input.method);
  if (!settings.paymentMethods.includes(method)) {
    throw new DomainError("VALIDATION_ERROR", "This payment method is not enabled in booking settings.");
  }

  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      await db.collection(COLLECTION_NAMES.bookings).updateOne(
        { _id: booking._id },
        { $inc: { paymentLedgerSeq: 1 }, $set: { updatedAt: new Date() } },
        { session }
      );
      const payments = await loadPayments(db, booking._id, session);
      const summary = summarizeLedger({
        quotedTotalMinor: quotedTotalMinorOf(typeof booking.total === "number" ? booking.total : null, bookingCurrency),
        currency: bookingCurrency,
        entries: toLedgerEntries(payments),
      });
      assertPaymentFitsLedger({ kind: input.kind, amountMinor: input.amountMinor, summary });

      if (input.reference) {
        const duplicate = await db.collection(COLLECTION_NAMES.payments).findOne({ reference: input.reference }, { session });
        if (duplicate) throw new DomainError("DUPLICATE_CODE", "This payment reference is already recorded.");
      }

      const now = new Date();
      await db.collection(COLLECTION_NAMES.payments).insertOne(
        {
          bookingId: booking._id,
          kind: input.kind,
          amountMinor: input.amountMinor,
          amount: input.amountMinor / 100,
          currency: input.currency.toUpperCase(),
          method,
          ...(input.reference ? { reference: input.reference } : {}),
          paidAt: new Date(input.paidAt),
          note: input.note || "",
          reason: input.reason || null,
          actorUid: actor.uid,
          status: "posted",
          ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
          recordedAt: now,
          createdAt: now,
        },
        { session }
      );
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new DomainError("DUPLICATE_CODE", "This payment reference or idempotency key is already recorded.");
    }
    throw error;
  } finally {
    await session.endSession();
  }

  try {
    await enqueueAndProcess(db, reservationId, "payment_recorded");
  } catch {
    // Payment is already committed; notification failure must not roll it back.
  }
  return getPaymentLedger(db, reservationId);
}

export async function reverseReservationPayment(
  client: MongoClient,
  db: Db,
  reservationId: string,
  paymentId: string,
  raw: unknown,
  actor: Actor
) {
  const input = reversePaymentSchema.parse(raw);
  if (!ObjectId.isValid(paymentId)) throw new DomainError("VALIDATION_ERROR", "Invalid payment id.");
  const booking = await loadBooking(db, reservationId);
  const original = (await db.collection(COLLECTION_NAMES.payments).findOne({
    _id: new ObjectId(paymentId),
    $or: [{ bookingId: booking._id }, { bookingId: booking._id.toString() }],
  })) as StoredPayment | null;
  if (!original) throw new DomainError("NOT_FOUND", "Payment was not found.");
  if (original.kind === "reversal") {
    throw new DomainError("VALIDATION_ERROR", "A reversal entry cannot be reversed.");
  }

  const session = client.startSession();
  const reversalId = new ObjectId();
  try {
    await session.withTransaction(async () => {
      await db.collection(COLLECTION_NAMES.bookings).updateOne(
        { _id: booking._id },
        { $inc: { paymentLedgerSeq: 1 }, $set: { updatedAt: new Date() } },
        { session }
      );
      const existingReversal = await db.collection(COLLECTION_NAMES.payments).findOne(
        { reversesPaymentId: original._id.toString() },
        { session }
      );
      if (existingReversal || original.status === "reversed" || original.reversedByPaymentId) {
        throw new DomainError("VALIDATION_ERROR", "This payment has already been reversed.");
      }
      const now = new Date();
      await db.collection(COLLECTION_NAMES.payments).insertOne(
        {
          _id: reversalId,
          bookingId: booking._id,
          kind: "reversal",
          amountMinor: original.amountMinor || Math.round(Number(original.amount || 0) * 100),
          amount: original.amount || 0,
          currency: original.currency,
          method: original.method,
          paidAt: now,
          note: "",
          reason: input.reason,
          actorUid: actor.uid,
          status: "posted",
          reversesPaymentId: original._id.toString(),
          recordedAt: now,
          createdAt: now,
        },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  return getPaymentLedger(db, reservationId);
}
