import { describe, expect, it } from "vitest";
import { DomainError } from "@/lib/domain/errors";
import {
  assertLedgerCurrency,
  assertPaymentFitsLedger,
  depositDueMinor,
  quotedTotalMinorOf,
  summarizeLedger,
} from "@/lib/domain/payments/ledger";
import { canRetryNotification, notificationStatusLabel, safeProviderError } from "@/lib/domain/notifications/outbox";

describe("payment ledger rules", () => {
  it("labels historical bookings with no ledger as unknown", () => {
    const summary = summarizeLedger({
      quotedTotalMinor: 30000,
      currency: "USD",
      entries: [],
      bookingPaymentStatus: "paid",
    });
    expect(summary.historicalUnknown).toBe(true);
    expect(summary.paymentState).toBe("unknown");
    expect(summary.balanceMinor).toBeNull();
  });

  it("computes paid, refunded and balance from posted entries", () => {
    const summary = summarizeLedger({
      quotedTotalMinor: 30000,
      currency: "USD",
      entries: [
        { id: "1", kind: "deposit", amountMinor: 10000, currency: "USD" },
        { id: "2", kind: "balance", amountMinor: 20000, currency: "USD" },
        { id: "3", kind: "refund", amountMinor: 5000, currency: "USD" },
      ],
    });
    expect(summary.paidMinor).toBe(30000);
    expect(summary.refundedMinor).toBe(5000);
    expect(summary.netPaidMinor).toBe(25000);
    expect(summary.balanceMinor).toBe(5000);
    expect(summary.paymentState).toBe("partially_refunded");
  });

  it("ignores reversed original entries", () => {
    const summary = summarizeLedger({
      quotedTotalMinor: 30000,
      currency: "USD",
      entries: [
        { id: "1", kind: "deposit", amountMinor: 10000, currency: "USD" },
        { id: "2", kind: "reversal", amountMinor: 10000, currency: "USD", reversesPaymentId: "1" },
      ],
    });
    expect(summary.paidMinor).toBe(0);
    expect(summary.paymentState).toBe("unpaid");
  });

  it("rejects currency mismatches, overpayments and excess refunds", () => {
    expect(() => assertLedgerCurrency("LKR", "USD")).toThrow(DomainError);
    const summary = summarizeLedger({
      quotedTotalMinor: 30000,
      currency: "USD",
      entries: [{ id: "1", kind: "deposit", amountMinor: 10000, currency: "USD" }],
    });
    expect(() => assertPaymentFitsLedger({ kind: "balance", amountMinor: 25000, summary })).toThrow(DomainError);
    expect(() => assertPaymentFitsLedger({ kind: "refund", amountMinor: 15000, summary })).toThrow(DomainError);
  });

  it("shows deposit due only when a deposit policy is recorded", () => {
    expect(depositDueMinor({ quotedTotalMinor: 30000, depositEnabled: false, depositPercent: 30, paidMinor: 0 })).toBeNull();
    expect(depositDueMinor({ quotedTotalMinor: 30000, depositEnabled: true, depositPercent: null, paidMinor: 0 })).toBeNull();
    expect(depositDueMinor({ quotedTotalMinor: 30000, depositEnabled: true, depositPercent: 30, paidMinor: 0 })).toBe(9000);
    expect(quotedTotalMinorOf(300, "USD")).toBe(30000);
  });
});

describe("notification delivery wording", () => {
  it("does not claim guest receipt when a provider accepts a request", () => {
    expect(notificationStatusLabel("sent")).toContain("Guest receipt is not confirmed");
    expect(notificationStatusLabel("queued")).toBe("Queued");
    expect(notificationStatusLabel("failed")).toBe("Failed");
    expect(notificationStatusLabel("delivery_unknown")).toBe("Delivery unknown");
    expect(canRetryNotification("failed", 1)).toBe(true);
    expect(canRetryNotification("sent", 1)).toBe(false);
    expect(canRetryNotification("failed", 3)).toBe(false);
  });

  it("redacts credentials from provider errors", () => {
    expect(safeProviderError(new Error("Bearer abc.def api_key=secret"))).not.toContain("abc.def");
    expect(safeProviderError(new Error("Bearer abc.def api_key=secret"))).not.toContain("secret");
  });
});
