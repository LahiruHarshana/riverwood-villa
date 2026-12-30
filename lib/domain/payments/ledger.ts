import { DomainError } from "@/lib/domain/errors";
import { assertCurrency, majorToMinor } from "@/lib/domain/money/money";
import type { SupportedCurrency } from "@/lib/domain/money/types";

export const PAYMENT_KINDS = ["deposit", "balance", "refund", "correction", "reversal"] as const;
export const PAYMENT_METHODS = ["pay_at_property", "bank_transfer"] as const;

export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export type LedgerPaymentMethod = (typeof PAYMENT_METHODS)[number];

export type LedgerEntry = {
  id: string;
  kind: PaymentKind;
  amountMinor: number;
  currency: string;
  method?: string | null;
  reference?: string | null;
  status?: string | null;
  reversesPaymentId?: string | null;
  reversedByPaymentId?: string | null;
};

export type LedgerSummary = {
  quotedTotalMinor: number | null;
  currency: string | null;
  paidMinor: number;
  refundedMinor: number;
  netPaidMinor: number;
  balanceMinor: number | null;
  paymentState: "unknown" | "unpaid" | "partially_paid" | "paid" | "partially_refunded" | "refunded";
  historicalUnknown: boolean;
};

export function quotedTotalMinorOf(total: number | null | undefined, currency: string | null | undefined): number | null {
  if (typeof total !== "number" || !Number.isFinite(total) || !currency) return null;
  return majorToMinor(total, assertCurrency(currency));
}

export function assertPositiveMinor(amountMinor: number): number {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new DomainError("VALIDATION_ERROR", "Amount must be a positive integer in minor units.");
  }
  return amountMinor;
}

export function assertLedgerCurrency(currency: string, bookingCurrency: string): SupportedCurrency {
  const paymentCurrency = assertCurrency(currency);
  const expected = assertCurrency(bookingCurrency);
  if (paymentCurrency !== expected) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `Payment currency ${paymentCurrency} does not match the reservation currency ${expected}.`
    );
  }
  return paymentCurrency;
}

export function summarizeLedger(input: {
  quotedTotalMinor: number | null;
  currency: string | null;
  entries: LedgerEntry[];
  bookingPaymentStatus?: string | null;
}): LedgerSummary {
  const reversedIds = new Set(
    input.entries.filter((entry) => entry.kind === "reversal" && entry.reversesPaymentId).map((entry) => entry.reversesPaymentId as string)
  );
  const active = input.entries.filter(
    (entry) => entry.kind !== "reversal" && entry.status !== "reversed" && !entry.reversedByPaymentId && !reversedIds.has(entry.id)
  );
  if (!input.entries.length) {
    return {
      quotedTotalMinor: input.quotedTotalMinor,
      currency: input.currency,
      paidMinor: 0,
      refundedMinor: 0,
      netPaidMinor: 0,
      balanceMinor: null,
      paymentState: "unknown",
      historicalUnknown: true,
    };
  }

  let paidMinor = 0;
  let refundedMinor = 0;
  for (const entry of active) {
    if (entry.kind === "refund") refundedMinor += entry.amountMinor;
    else if (entry.kind === "reversal") {
      // Reversals are represented by marking the original reversed; ignore standalone rows.
    } else {
      paidMinor += entry.amountMinor;
    }
  }

  const netPaidMinor = paidMinor - refundedMinor;
  const quoted = input.quotedTotalMinor;
  let paymentState: LedgerSummary["paymentState"] = "unpaid";
  if (refundedMinor > 0 && netPaidMinor <= 0) paymentState = "refunded";
  else if (refundedMinor > 0) paymentState = "partially_refunded";
  else if (quoted != null && netPaidMinor >= quoted && quoted > 0) paymentState = "paid";
  else if (netPaidMinor > 0) paymentState = "partially_paid";

  return {
    quotedTotalMinor: quoted,
    currency: input.currency,
    paidMinor,
    refundedMinor,
    netPaidMinor,
    balanceMinor: quoted == null ? null : quoted - netPaidMinor,
    paymentState,
    historicalUnknown: false,
  };
}

export function assertPaymentFitsLedger(input: {
  kind: PaymentKind;
  amountMinor: number;
  summary: LedgerSummary;
}) {
  assertPositiveMinor(input.amountMinor);
  if (input.kind === "refund") {
    if (input.summary.historicalUnknown || input.summary.netPaidMinor <= 0) {
      throw new DomainError("VALIDATION_ERROR", "A refund cannot exceed recorded payments.");
    }
    if (input.amountMinor > input.summary.netPaidMinor) {
      throw new DomainError("VALIDATION_ERROR", "A refund cannot exceed recorded payments.");
    }
    return;
  }
  if (input.kind === "reversal") return;
  if (input.summary.quotedTotalMinor == null) {
    throw new DomainError("VALIDATION_ERROR", "The reservation quoted total is not recorded.");
  }
  if (input.summary.netPaidMinor + input.amountMinor > input.summary.quotedTotalMinor) {
    throw new DomainError("VALIDATION_ERROR", "This payment would exceed the quoted total.");
  }
}

export function depositDueMinor(input: {
  quotedTotalMinor: number | null;
  depositEnabled: boolean;
  depositPercent: number | null;
  paidMinor: number;
}): number | null {
  if (!input.depositEnabled || input.depositPercent == null || input.quotedTotalMinor == null) return null;
  const due = Math.round(input.quotedTotalMinor * (input.depositPercent / 100));
  return Math.max(0, due - input.paidMinor);
}
