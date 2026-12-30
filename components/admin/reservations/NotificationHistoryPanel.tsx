"use client";

import { useState } from "react";
import { AdminCard } from "@/components/admin/ui/AdminCard";
import { retryReservationNotification, ReservationRequestError } from "@/lib/admin/reservation-client";

type NotificationRow = {
  id: string;
  event: string;
  channel: string;
  template: string;
  status: string;
  statusLabel: string;
  attempts: number;
  maxAttempts: number;
  errorSummary: string | null;
  retryAvailable: boolean;
  lastAttemptAt: string | null;
};

export function NotificationHistoryPanel({
  notifications,
  onChanged,
}: {
  notifications: NotificationRow[];
  onChanged: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  return (
    <AdminCard>
      <h2 className="admin-detail-section-title mb-3">Notification history</h2>
      <p className="text-sm mb-3">
        Server-sent messages are listed here. A sent status means the provider accepted the request. Guest receipt is not confirmed.
        Manual WhatsApp actions stay in the guest composer below.
      </p>
      {notifications.length === 0 ? (
        <p className="text-sm">No server notification records for this reservation.</p>
      ) : (
        <ul className="space-y-2" data-testid="notification-history">
          {notifications.map((row) => (
            <li key={row.id} className="text-sm rounded-md border p-3" style={{ borderColor: "var(--ops-border)" }}>
              <p>
                <strong>{row.event.replaceAll("_", " ")}</strong> · {row.channel} · {row.template}
              </p>
              <p data-testid={`notification-status-${row.id}`}>{row.statusLabel}</p>
              <p>
                Attempts: {row.attempts} of {row.maxAttempts}
              </p>
              {row.errorSummary ? <p>Error: {row.errorSummary}</p> : null}
              {row.retryAvailable ? (
                <button type="button" className="admin-btn admin-btn-secondary mt-2" onClick={() => setPendingId(row.id)}>
                  Retry notification
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p className="text-sm mt-3" role="alert">
          {error}
        </p>
      ) : null}
      {pendingId ? (
        <div className="mt-4 grid gap-3" role="dialog" aria-labelledby="retry-notification-title">
          <h3 id="retry-notification-title" className="font-semibold">
            Retry failed notification
          </h3>
          <p className="text-sm">Retry sends the same notification intent again. It does not create a new reservation or payment.</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
            I confirm this retry
          </label>
          <div className="flex gap-2">
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setPendingId(null)}>
              Cancel retry
            </button>
            <button
              type="button"
              className="admin-primary-button"
              disabled={!confirm}
              onClick={async () => {
                setError(null);
                try {
                  await retryReservationNotification(pendingId, { confirm: true });
                  setPendingId(null);
                  setConfirm(false);
                  await onChanged();
                } catch (err) {
                  setError((err as ReservationRequestError).message || "Notification could not be retried.");
                }
              }}
            >
              Confirm retry
            </button>
          </div>
        </div>
      ) : null}
    </AdminCard>
  );
}
