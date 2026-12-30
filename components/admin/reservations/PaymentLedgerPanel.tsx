"use client";

import { useState } from "react";
import { AdminCard } from "@/components/admin/ui/AdminCard";
import { formatMinorMoney } from "@/lib/admin/format";
import { recordReservationPayment, reverseReservationPayment, ReservationRequestError } from "@/lib/admin/reservation-client";

type LedgerEntry = {
  id: string;
  kind: string;
  amountMinor: number | null;
  currency: string | null;
  method: string | null;
  reference: string | null;
  status: string | null;
  note: string | null;
  reason: string | null;
  paidAt: string | null;
  reversesPaymentId: string | null;
};

type PaymentLedger = {
  quotedTotalMinor: number | null;
  currency: string | null;
  paidMinor: number | null;
  refundedMinor: number | null;
  balanceMinor: number | null;
  paymentStateLabel: string;
  historicalUnknown: boolean;
  depositDueMinor: number | null;
  balanceDueMinor: number | null;
  depositPolicyConfigured: boolean;
  entries: LedgerEntry[];
};

function moneyOrUnknown(amountMinor: number | null, currency: string | null, unknown: boolean) {
  if (unknown || amountMinor == null) return "Unknown";
  return formatMinorMoney(amountMinor, currency || "USD");
}

export function PaymentLedgerPanel({
  reservationId,
  ledger,
  onChanged,
}: {
  reservationId: string;
  ledger: PaymentLedger;
  onChanged: () => Promise<void>;
}) {
  const currency = ledger.currency || "USD";
  const [kind, setKind] = useState("deposit");
  const [amountMajor, setAmountMajor] = useState("");
  const [method, setMethod] = useState("pay_at_property");
  const [reference, setReference] = useState("");
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reverseId, setReverseId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseConfirm, setReverseConfirm] = useState(false);

  const reversedIds = new Set(ledger.entries.filter((entry) => entry.kind === "reversal" && entry.reversesPaymentId).map((entry) => entry.reversesPaymentId));

  return (
    <AdminCard>
      <h2 className="admin-detail-section-title mb-3">Payment ledger</h2>
      <p className="text-sm mb-3" data-testid="payment-ledger-state">
        {ledger.historicalUnknown
          ? "Payment information is unknown. A confirmed status does not mean this reservation was paid."
          : `Ledger state: ${ledger.paymentStateLabel}`}
      </p>
      <DetailRow label="Quoted total" value={ledger.quotedTotalMinor == null ? "Unknown" : formatMinorMoney(ledger.quotedTotalMinor, currency)} />
      <DetailRow label="Paid amount" value={moneyOrUnknown(ledger.paidMinor, currency, ledger.historicalUnknown)} />
      <DetailRow label="Refunded amount" value={moneyOrUnknown(ledger.refundedMinor, currency, ledger.historicalUnknown)} />
      <DetailRow label="Balance" value={moneyOrUnknown(ledger.balanceMinor, currency, ledger.historicalUnknown)} />
      {ledger.depositPolicyConfigured ? (
        <DetailRow
          label="Deposit due"
          value={ledger.depositDueMinor == null ? "Unknown" : formatMinorMoney(ledger.depositDueMinor, currency)}
        />
      ) : null}
      {ledger.depositPolicyConfigured && !ledger.historicalUnknown ? (
        <DetailRow
          label="Balance due"
          value={ledger.balanceDueMinor == null ? "Unknown" : formatMinorMoney(ledger.balanceDueMinor, currency)}
        />
      ) : null}

      <h3 className="font-semibold mt-4 mb-2">History</h3>
      {ledger.entries.length === 0 ? (
        <p className="text-sm">No payment ledger entries recorded.</p>
      ) : (
        <ul className="space-y-2" data-testid="payment-ledger-history">
          {ledger.entries.map((entry) => (
            <li key={entry.id} className="text-sm rounded-md border p-3" style={{ borderColor: "var(--ops-border)" }}>
              <p>
                <strong>{entry.kind}</strong> · {entry.amountMinor == null ? "Unknown" : formatMinorMoney(entry.amountMinor, entry.currency || currency)} ·{" "}
                {entry.method || "Method not recorded"}
              </p>
              <p>Reference: {entry.reference || "Not recorded"}</p>
              <p>Date: {entry.paidAt ? entry.paidAt.slice(0, 10) : "Not recorded"}</p>
              {entry.reason ? <p>Reason: {entry.reason}</p> : null}
              {entry.kind !== "reversal" && !reversedIds.has(entry.id) ? (
                <button type="button" className="admin-btn admin-btn-secondary mt-2" onClick={() => setReverseId(entry.id)}>
                  Reverse entry
                </button>
              ) : null}
              {reversedIds.has(entry.id) ? <p>Reversed by a later ledger entry.</p> : null}
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-4 grid gap-3"
        data-testid="record-payment-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError(null);
          try {
            const amountMinor = Math.round(Number(amountMajor) * 100);
            await recordReservationPayment(reservationId, {
              kind,
              amountMinor,
              currency,
              method,
              reference: reference || undefined,
              paidAt,
              note: note || undefined,
              reason: reason || undefined,
              confirm,
              idempotencyKey: `pay-${reservationId}-${kind}-${amountMinor}-${reference || "none"}-${paidAt}`,
            });
            setAmountMajor("");
            setReference("");
            setNote("");
            setReason("");
            setConfirm(false);
            await onChanged();
          } catch (err) {
            setError((err as ReservationRequestError).message || "Payment could not be recorded.");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h3 className="font-semibold">Record payment</h3>
        <label className="admin-field-label">
          Kind
          <select className="admin-input" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="deposit">Deposit</option>
            <option value="balance">Balance payment</option>
            <option value="refund">Refund</option>
            <option value="correction">Correction</option>
          </select>
        </label>
        <label className="admin-field-label">
          Amount
          <input className="admin-input" inputMode="decimal" value={amountMajor} onChange={(e) => setAmountMajor(e.target.value)} />
        </label>
        <label className="admin-field-label">
          Method
          <select className="admin-input" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="pay_at_property">Pay at property</option>
            <option value="bank_transfer">Bank transfer</option>
          </select>
        </label>
        <label className="admin-field-label">
          Transaction or receipt reference
          <input className="admin-input" value={reference} onChange={(e) => setReference(e.target.value)} />
        </label>
        <label className="admin-field-label">
          Date
          <input className="admin-input" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        </label>
        <label className="admin-field-label">
          Internal note
          <textarea className="admin-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {kind === "refund" || kind === "correction" ? (
          <label className="admin-field-label">
            Reason
            <textarea className="admin-input" value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          I confirm this payment ledger entry
        </label>
        {error ? (
          <p className="text-sm" role="alert" data-testid="payment-validation-error">
            {error}
          </p>
        ) : null}
        <button type="submit" className="admin-primary-button" disabled={saving || !confirm}>
          Record payment
        </button>
      </form>

      {reverseId ? (
        <div className="mt-4 grid gap-3" role="dialog" aria-labelledby="reverse-payment-title">
          <h3 id="reverse-payment-title" className="font-semibold">
            Reverse ledger entry
          </h3>
          <p className="text-sm">Posted entries stay in history. A reversal adds a new entry with a reason.</p>
          <label className="admin-field-label">
            Reason
            <textarea className="admin-input" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={reverseConfirm} onChange={(e) => setReverseConfirm(e.target.checked)} />
            I confirm this reversal
          </label>
          <div className="flex gap-2">
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setReverseId(null)}>
              Keep entry
            </button>
            <button
              type="button"
              className="admin-primary-button"
              disabled={!reverseConfirm || !reverseReason.trim()}
              onClick={async () => {
                setSaving(true);
                setError(null);
                try {
                  await reverseReservationPayment(reservationId, reverseId, {
                    reason: reverseReason,
                    confirm: true,
                    idempotencyKey: `reverse-${reverseId}`,
                  });
                  setReverseId(null);
                  setReverseReason("");
                  setReverseConfirm(false);
                  await onChanged();
                } catch (err) {
                  setError((err as ReservationRequestError).message || "Payment could not be reversed.");
                } finally {
                  setSaving(false);
                }
              }}
            >
              Confirm reversal
            </button>
          </div>
        </div>
      ) : null}
    </AdminCard>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 text-sm border-t" style={{ borderColor: "var(--ops-border)" }}>
      <span style={{ color: "var(--ops-muted)" }}>{label}</span>
      <span className="font-medium text-right break-all" style={{ color: "var(--ops-text)" }}>
        {value}
      </span>
    </div>
  );
}
