import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { enqueueAndProcess, listBookingNotifications, retryNotification } from "@/lib/services/notification-outbox";
import { getPaymentLedger, recordReservationPayment, reverseReservationPayment } from "@/lib/services/payments";
import { getReservationDetail, transitionReservation } from "@/lib/services/reservations";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";

const actor = { uid: "payment-tester" };

describe("payment ledger and notification outbox", () => {
  let mongo: TestMongo;
  let roomId: ObjectId;
  let historicalId: ObjectId;
  let payableId: ObjectId;
  let pendingId: ObjectId;

  beforeAll(async () => {
    process.env.NOTIFICATION_PROVIDER = "fake";
    process.env.NOTIFICATION_FAKE_OUTCOME = "success";
    mongo = await createTestMongo("payments");
    await initializeBookingSettings(mongo.db);
    roomId = new ObjectId();
    historicalId = new ObjectId();
    payableId = new ObjectId();
    pendingId = new ObjectId();
    await mongo.db.collection(roomsCollectionName()).insertOne({
      _id: roomId,
      name: "Deluxe Double Room",
      pricePerNight: 100,
      currency: "USD",
    });
    await mongo.db.collection(COLLECTION_NAMES.bookings).insertMany([
      {
        _id: historicalId,
        bookingReference: "RW-PAY-HIST",
        roomId: roomId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Historical Guest",
        guestEmail: "historical@example.test",
        guestPhone: "+94770000011",
        checkIn: new Date("2026-10-10T00:00:00.000Z"),
        checkOut: new Date("2026-10-12T00:00:00.000Z"),
        guests: 2,
        status: "confirmed",
        total: 200,
        currency: "USD",
        pricingSnapshot: { total: 200, currency: "USD", immutable: true },
        version: 0,
        createdAt: new Date("2026-10-01T00:00:00.000Z"),
      },
      {
        _id: payableId,
        bookingReference: "RW-PAY-OPEN",
        roomId: roomId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Payable Guest",
        guestEmail: "payable@example.test",
        guestPhone: "+94770000012",
        checkIn: new Date("2026-10-14T00:00:00.000Z"),
        checkOut: new Date("2026-10-17T00:00:00.000Z"),
        guests: 2,
        status: "confirmed",
        total: 300,
        currency: "USD",
        pricingSnapshot: { total: 300, currency: "USD", immutable: true },
        version: 0,
        createdAt: new Date("2026-10-02T00:00:00.000Z"),
      },
      {
        _id: pendingId,
        bookingReference: "RW-PAY-PEND",
        roomId: roomId.toString(),
        roomName: "Deluxe Double Room",
        guestName: "Pending Guest",
        guestEmail: "pending@example.test",
        guestPhone: "+94770000013",
        checkIn: new Date("2026-10-20T00:00:00.000Z"),
        checkOut: new Date("2026-10-22T00:00:00.000Z"),
        guests: 2,
        status: "pending",
        total: 200,
        currency: "USD",
        version: 0,
        createdAt: new Date("2026-10-03T00:00:00.000Z"),
      },
    ]);
    await mongo.db.collection("roomBlocks").insertMany(
      ["2026-10-20", "2026-10-21"].map((dateKey) => ({
        roomId: roomId.toString(),
        bookingId: pendingId.toString(),
        dateKey,
        active: true,
        status: "pending",
      }))
    );
  });

  afterAll(async () => {
    await mongo.stop();
  });

  it("does not infer payment for a confirmed historical booking", async () => {
    const ledger = await getPaymentLedger(mongo.db, historicalId.toString());
    expect(ledger.historicalUnknown).toBe(true);
    expect(ledger.paidMinor).toBeNull();
    expect(ledger.paymentStateLabel).toBe("Unknown");
    const detail = await getReservationDetail(mongo.db, historicalId.toString());
    expect(detail.reservation.paymentStatusLabel).toBe("Not recorded");
    expect(detail.reservation.pricingSnapshot).toEqual({ total: 200, currency: "USD", immutable: true });
  });

  it("records a deposit and keeps the price snapshot immutable", async () => {
    const ledger = await recordReservationPayment(
      mongo.client,
      mongo.db,
      payableId.toString(),
      {
        kind: "deposit",
        amountMinor: 10000,
        currency: "USD",
        method: "bank_transfer",
        reference: "RCPT-100",
        paidAt: "2026-10-04",
        note: "Synthetic deposit",
        confirm: true,
        idempotencyKey: "pay-deposit-1",
      },
      actor
    );
    expect(ledger.paidMinor).toBe(10000);
    expect(ledger.balanceMinor).toBe(20000);
    const booking = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ _id: payableId });
    expect(booking?.pricingSnapshot).toEqual({ total: 300, currency: "USD", immutable: true });
    expect(booking?.total).toBe(300);
  });

  it("replays the same idempotency key without duplicating the payment", async () => {
    const first = await getPaymentLedger(mongo.db, payableId.toString());
    const second = await recordReservationPayment(
      mongo.client,
      mongo.db,
      payableId.toString(),
      {
        kind: "deposit",
        amountMinor: 10000,
        currency: "USD",
        method: "bank_transfer",
        reference: "RCPT-100",
        paidAt: "2026-10-04",
        confirm: true,
        idempotencyKey: "pay-deposit-1",
      },
      actor
    );
    expect(second.entries).toHaveLength(first.entries.length);
  });

  it("rejects duplicate references, currency mismatches, overpayments and excess refunds", async () => {
    await expect(
      recordReservationPayment(
        mongo.client,
        mongo.db,
        payableId.toString(),
        {
          kind: "balance",
          amountMinor: 5000,
          currency: "USD",
          method: "pay_at_property",
          reference: "RCPT-100",
          paidAt: "2026-10-05",
          confirm: true,
        },
        actor
      )
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      recordReservationPayment(
        mongo.client,
        mongo.db,
        payableId.toString(),
        {
          kind: "balance",
          amountMinor: 5000,
          currency: "LKR",
          method: "pay_at_property",
          paidAt: "2026-10-05",
          confirm: true,
        },
        actor
      )
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      recordReservationPayment(
        mongo.client,
        mongo.db,
        payableId.toString(),
        {
          kind: "balance",
          amountMinor: 25000,
          currency: "USD",
          method: "pay_at_property",
          paidAt: "2026-10-05",
          confirm: true,
        },
        actor
      )
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      recordReservationPayment(
        mongo.client,
        mongo.db,
        payableId.toString(),
        {
          kind: "refund",
          amountMinor: 15000,
          currency: "USD",
          method: "bank_transfer",
          paidAt: "2026-10-05",
          reason: "Too large",
          confirm: true,
        },
        actor
      )
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("allows only one concurrent payment that would overfill the quoted total", async () => {
    const payload = {
      kind: "balance" as const,
      amountMinor: 20000,
      currency: "USD",
      method: "pay_at_property" as const,
      paidAt: "2026-10-06",
      confirm: true as const,
    };
    const results = await Promise.allSettled([
      recordReservationPayment(mongo.client, mongo.db, payableId.toString(), { ...payload, reference: "CONC-A" }, actor),
      recordReservationPayment(mongo.client, mongo.db, payableId.toString(), { ...payload, reference: "CONC-B" }, actor),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const ledger = await getPaymentLedger(mongo.db, payableId.toString());
    expect(ledger.paidMinor).toBe(30000);
  });

  it("reverses a posted entry without deleting it", async () => {
    const before = await getPaymentLedger(mongo.db, payableId.toString());
    const deposit = before.entries.find((entry) => entry.reference === "RCPT-100");
    expect(deposit).toBeTruthy();
    const after = await reverseReservationPayment(
      mongo.client,
      mongo.db,
      payableId.toString(),
      deposit!.id,
      { reason: "Recorded against the wrong receipt", confirm: true },
      actor
    );
    expect(after.entries.some((entry) => entry.id === deposit!.id)).toBe(true);
    expect(after.entries.some((entry) => entry.kind === "reversal" && entry.reversesPaymentId === deposit!.id)).toBe(true);
    expect(after.paidMinor).toBe(20000);
  });

  it("creates an outbox record after confirmation and keeps the reservation if the provider fails", async () => {
    process.env.NOTIFICATION_FAKE_OUTCOME = "fail";
    const confirmed = await transitionReservation(
      mongo.client,
      mongo.db,
      pendingId.toString(),
      { status: "confirmed", expectedVersion: 0, idempotencyKey: "confirm-pending-pay" },
      actor
    );
    expect(confirmed.reservation.status).toBe("confirmed");
    const notifications = await listBookingNotifications(mongo.db, pendingId.toString());
    expect(notifications.length).toBeGreaterThan(0);
    expect(notifications[0]?.status).toBe("failed");
    const booking = await mongo.db.collection(COLLECTION_NAMES.bookings).findOne({ _id: pendingId });
    expect(booking?.status).toBe("confirmed");
  });

  it("retries a failed notification idempotently and bounds attempts", async () => {
    process.env.NOTIFICATION_FAKE_OUTCOME = "success";
    const notifications = await listBookingNotifications(mongo.db, pendingId.toString());
    const failed = notifications.find((row) => row.status === "failed");
    expect(failed).toBeTruthy();
    const retried = await retryNotification(mongo.db, failed!.id, { confirm: true });
    expect(retried.status).toBe("sent");
    expect(retried.statusLabel).toContain("Guest receipt is not confirmed");
    await expect(retryNotification(mongo.db, failed!.id, { confirm: true })).rejects.toBeInstanceOf(DomainError);
    await enqueueAndProcess(mongo.db, pendingId.toString(), "staff_confirmation");
    const after = await listBookingNotifications(mongo.db, pendingId.toString());
    expect(after.filter((row) => row.event === "staff_confirmation" && row.channel === "email")).toHaveLength(1);
  });
});
