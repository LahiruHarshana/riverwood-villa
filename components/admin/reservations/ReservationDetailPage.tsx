"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { BookingStatusBadge } from "@/components/admin/BookingStatusBadge";
import { GuestWhatsAppComposer } from "@/components/admin/GuestWhatsAppComposer";
import { NotificationHistoryPanel } from "@/components/admin/reservations/NotificationHistoryPanel";
import { PaymentLedgerPanel } from "@/components/admin/reservations/PaymentLedgerPanel";
import { AdminCard } from "@/components/admin/ui/AdminCard";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { deleteBooking, type Booking } from "@/lib/firestore/bookings";
import {
  appendReservationNote,
  applyReservationModification,
  fetchReservationDetail,
  previewReservationModification,
  ReservationRequestError,
  transitionReservation,
  updateReservationGuest,
} from "@/lib/admin/reservation-client";
import { formatMoney, formatPropertyDate } from "@/lib/admin/format";
import { canTransition } from "@/lib/domain/reservations/transitions";
import type { ReservationStatus } from "@/lib/domain/reservations/types";
import Swal from "sweetalert2";

const ACTION_LABELS: Record<string, string> = {
  confirmed: "Confirm reservation",
  declined: "Decline reservation",
  cancelled: "Cancel reservation",
  checked_in: "Check in",
  checked_out: "Check out",
  no_show: "Mark no-show",
  expired: "Mark expired",
};

const DESTRUCTIVE = new Set(["declined", "cancelled", "no_show", "expired"]);

type ReservationItemView = {
  id: string;
  synthetic?: boolean;
  roomTypeName?: string | null;
  quantity?: number | null;
  assignedUnitIds?: string[];
};

type ReservationView = {
  reference: string;
  status: string;
  source?: string | null;
  inventoryAuthority?: string;
  version?: number;
  historicalTotal?: number | null;
  historicalCurrency?: string | null;
  paymentStatusLabel?: string;
  paymentMethod?: string | null;
  outstandingBalanceLabel?: string;
  paymentLedger?: {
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
    entries: Array<{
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
    }>;
  };
  notifications?: Array<{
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
  }>;
  guest?: { name?: string | null; email?: string | null; phone?: string | null };
  checkIn?: string | null;
  checkOut?: string | null;
  nights?: number | null;
  guests?: number | null;
  items?: ReservationItemView[];
  assignmentUnavailableReason?: string | null;
  internalNotes?: string | null;
};

type ReservationEventView = {
  id: string;
  type: string;
  createdAt?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
};

type DetailState = {
  reservation: ReservationView;
  events: ReservationEventView[];
  booking: Booking;
};

type ModifyPreview = {
  proposed: { checkIn: string; checkOut: string };
};

export function ReservationDetailPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const id = params?.id as string;
  const listHref = pathname.startsWith("/admin/reservations") ? "/admin/reservations" : "/admin/bookings";
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [conflict, setConflict] = useState<string | null>(null);
  const [guestForm, setGuestForm] = useState({ guestName: "", guestEmail: "", guestPhone: "", specialRequests: "" });
  const [note, setNote] = useState("");
  const [modify, setModify] = useState({ checkIn: "", checkOut: "", priceDecision: "keep_original_snapshot", staffAdjustmentNote: "" });
  const [preview, setPreview] = useState<ModifyPreview | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (options?: { quiet?: boolean }) => {
    try {
      if (!options?.quiet) setLoading(true);
      const data = await fetchReservationDetail(id);
      const booking = {
        ...data.booking,
        checkIn: new Date(data.booking.checkIn),
        checkOut: new Date(data.booking.checkOut),
        createdAt: new Date(data.booking.createdAt),
      } as Booking;
      setDetail({ reservation: data.reservation, events: data.events || [], booking });
      setGuestForm({
        guestName: data.reservation.guest?.name || data.booking.guestName || "",
        guestEmail: data.reservation.guest?.email || data.booking.guestEmail || "",
        guestPhone: data.reservation.guest?.phone || data.booking.guestPhone || "",
        specialRequests: data.booking.specialRequests || "",
      });
      setModify({
        checkIn: String(data.reservation.checkIn || "").slice(0, 10),
        checkOut: String(data.reservation.checkOut || "").slice(0, 10),
        priceDecision: "keep_original_snapshot",
        staffAdjustmentNote: "",
      });
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    (async () => {
      try {
        const data = await fetchReservationDetail(id);
        if (!active) return;
        const booking = {
          ...data.booking,
          checkIn: new Date(data.booking.checkIn),
          checkOut: new Date(data.booking.checkOut),
          createdAt: new Date(data.booking.createdAt),
        } as Booking;
        setDetail({ reservation: data.reservation, events: data.events || [], booking });
        setGuestForm({
          guestName: data.reservation.guest?.name || data.booking.guestName || "",
          guestEmail: data.reservation.guest?.email || data.booking.guestEmail || "",
          guestPhone: data.reservation.guest?.phone || data.booking.guestPhone || "",
          specialRequests: data.booking.specialRequests || "",
        });
        setModify({
          checkIn: String(data.reservation.checkIn || "").slice(0, 10),
          checkOut: String(data.reservation.checkOut || "").slice(0, 10),
          priceDecision: "keep_original_snapshot",
          staffAdjustmentNote: "",
        });
        setError(null);
      } catch (err) {
        if (!active) return;
        setError((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  const allowedActions = useMemo(() => {
    const status = detail?.reservation.status as ReservationStatus | undefined;
    if (!status) return [];
    return (["confirmed", "declined", "cancelled", "checked_in", "checked_out", "no_show", "expired"] as ReservationStatus[]).filter(
      (next) => next !== status && canTransition(status, next)
    );
  }, [detail]);

  const handleConflict = async (err: unknown) => {
    const requestError = err as ReservationRequestError;
    setConflict(requestError.message || "The reservation could not be updated.");
    if (requestError.status === 409) {
      await load({ quiet: true });
    }
  };

  const confirmTransition = async () => {
    if (!detail || !pendingStatus) return;
    setSaving(true);
    try {
      await transitionReservation(id, {
        status: pendingStatus,
        reason: reason || undefined,
        expectedVersion: detail.reservation.version,
        confirm: DESTRUCTIVE.has(pendingStatus),
        idempotencyKey: `status-${id}-${pendingStatus}-${detail.reservation.version}`,
      });
      setPendingStatus(null);
      setReason("");
      setConflict(null);
      await load({ quiet: true });
    } catch (err) {
      await handleConflict(err);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <AdminLoadingSkeleton variant="table" rows={8} />;
  if (error || !detail) {
    return <AdminErrorState title="Reservation not found" message={error || "Unable to load this reservation."} onRetry={load} />;
  }

  const reservation = detail.reservation;
  const booking = detail.booking;

  return (
    <div className="space-y-6 admin-fade-in">
      <AdminPageHeader
        kicker="Reservations"
        title="Reservation details"
        subtitle={`Reference ${reservation.reference} · Created ${booking.createdAt ? formatPropertyDate(booking.createdAt) : "Not recorded"}`}
        backHref={listHref}
        backLabel="Back to reservations"
        meta={<BookingStatusBadge status={reservation.status} />}
      />

      {conflict ? (
        <div className="admin-ops-card p-4" role="alert">
          <p className="font-semibold">Update could not be applied</p>
          <p className="text-sm mt-1">{conflict}</p>
          <button type="button" className="admin-btn admin-btn-secondary mt-3" onClick={() => void load()}>
            Refresh reservation
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)] admin-reservation-detail-layout">
        <aside className="space-y-5 admin-reservation-detail-aside">
          <AdminCard>
            <h2 className="admin-detail-section-title mb-3">Reservation</h2>
            <BookingStatusBadge status={reservation.status} />
            <DetailRow label="Reference" value={reservation.reference} />
            <DetailRow label="Source" value={reservation.source || "Not recorded"} />
            <DetailRow label="Inventory authority" value={reservation.inventoryAuthority || "Not recorded"} />
            <DetailRow label="Version" value={String(reservation.version ?? 0)} />
          </AdminCard>

          <AdminCard>
            <h2 className="admin-detail-section-title mb-3">Actions</h2>
            <div className="flex flex-col gap-2.5">
              {allowedActions.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={DESTRUCTIVE.has(status) ? "admin-danger-button w-full" : "admin-primary-button w-full"}
                  onClick={() => setPendingStatus(status)}
                >
                  {ACTION_LABELS[status]}
                </button>
              ))}
              {reservation.status === "cancelled" ? (
                <button
                  type="button"
                  className="admin-danger-button w-full"
                  onClick={async () => {
                    const result = await Swal.fire({
                      title: "Remove cancelled reservation?",
                      text: "This permanently removes the cancelled record.",
                      icon: "warning",
                      showCancelButton: true,
                    });
                    if (!result.isConfirmed) return;
                    await deleteBooking(booking.id);
                    router.push(listHref);
                  }}
                >
                  Remove record
                </button>
              ) : null}
            </div>
          </AdminCard>

          <AdminCard>
            <h2 className="admin-detail-section-title mb-3">Payment summary</h2>
            <DetailRow
              label="Historical total"
              value={
                reservation.historicalTotal == null
                  ? "Not recorded"
                  : formatMoney(reservation.historicalTotal, reservation.historicalCurrency || "USD")
              }
            />
            <DetailRow label="Currency" value={reservation.historicalCurrency || "Not recorded"} />
            <DetailRow label="Payment status" value={reservation.paymentStatusLabel || "Not recorded"} />
            <DetailRow label="Payment method" value={reservation.paymentMethod || "Not recorded"} />
            <DetailRow label="Outstanding balance" value={reservation.outstandingBalanceLabel || "Not recorded"} />
            <p className="text-xs mt-2" style={{ color: "var(--ops-muted)" }}>
              Payment status: {(reservation.paymentStatusLabel || "not recorded").toLowerCase()}
            </p>
          </AdminCard>

          {reservation.paymentLedger ? (
            <PaymentLedgerPanel reservationId={id} ledger={reservation.paymentLedger} onChanged={load} />
          ) : null}
        </aside>

        <div className="space-y-5 admin-reservation-detail-primary">
          <AdminCard>
            <h2 className="admin-detail-section-title mb-3">Guest information</h2>
            <div className="admin-info-row">{reservation.guest?.name || "Not recorded"}</div>
            <div className="admin-info-row">{reservation.guest?.email || "Not recorded"}</div>
            <div className="admin-info-row">{reservation.guest?.phone || "Not recorded"}</div>
            <form
              className="mt-4 grid gap-3"
              onSubmit={async (event) => {
                event.preventDefault();
                setSaving(true);
                try {
                  await updateReservationGuest(id, { ...guestForm, expectedVersion: reservation.version });
                  setConflict(null);
                  await load();
                } catch (err) {
                  await handleConflict(err);
                } finally {
                  setSaving(false);
                }
              }}
            >
              <label className="admin-field-label">
                Guest name
                <input className="admin-input" value={guestForm.guestName} onChange={(e) => setGuestForm({ ...guestForm, guestName: e.target.value })} />
              </label>
              <label className="admin-field-label">
                Email
                <input className="admin-input" value={guestForm.guestEmail} onChange={(e) => setGuestForm({ ...guestForm, guestEmail: e.target.value })} />
              </label>
              <label className="admin-field-label">
                Phone
                <input className="admin-input" value={guestForm.guestPhone} onChange={(e) => setGuestForm({ ...guestForm, guestPhone: e.target.value })} />
              </label>
              <button type="submit" className="admin-primary-button" disabled={saving}>
                Save guest details
              </button>
            </form>
          </AdminCard>

          <AdminCard>
            <h2 className="admin-detail-section-title mb-3">Stay and rooms</h2>
            <DetailRow label="Check-in" value={reservation.checkIn ? String(reservation.checkIn).slice(0, 10) : "Not recorded"} />
            <DetailRow label="Check-out" value={reservation.checkOut ? String(reservation.checkOut).slice(0, 10) : "Not recorded"} />
            <DetailRow label="Nights" value={reservation.nights == null ? "Not recorded" : String(reservation.nights)} />
            <DetailRow label="Guests" value={reservation.guests == null ? "Not recorded" : String(reservation.guests)} />
            {(reservation.items || []).map((item) => (
              <div key={item.id} className="mt-3 rounded-md border p-3" style={{ borderColor: "var(--ops-border)" }}>
                <p className="font-semibold">{item.roomTypeName || "Room type not recorded"}</p>
                <p className="text-sm">Quantity: {item.quantity ?? "Not recorded"}</p>
                <p className="text-sm">
                  Assigned units: {item.assignedUnitIds?.length ? item.assignedUnitIds.join(", ") : "Not assigned"}
                </p>
                {item.synthetic ? <p className="text-xs mt-1">Legacy booking shown as a single synthetic item.</p> : null}
              </div>
            ))}
            <p className="text-sm mt-3">{reservation.assignmentUnavailableReason}</p>
          </AdminCard>

          <AdminCard>
            <h2 className="admin-detail-section-title mb-3">Modify stay</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="admin-field-label">
                Check-in
                <input className="admin-input" type="date" value={modify.checkIn} onChange={(e) => setModify({ ...modify, checkIn: e.target.value })} />
              </label>
              <label className="admin-field-label">
                Check-out
                <input className="admin-input" type="date" value={modify.checkOut} onChange={(e) => setModify({ ...modify, checkOut: e.target.value })} />
              </label>
            </div>
            <label className="admin-field-label mt-3">
              Price decision
              <select
                className="admin-input"
                value={modify.priceDecision}
                onChange={(e) => setModify({ ...modify, priceDecision: e.target.value })}
              >
                <option value="keep_original_snapshot">Keep original pricing snapshot</option>
                <option value="record_staff_adjustment">Record a staff adjustment note</option>
              </select>
            </label>
            {modify.priceDecision === "record_staff_adjustment" ? (
              <label className="admin-field-label mt-3">
                Adjustment note
                <textarea
                  className="admin-input"
                  value={modify.staffAdjustmentNote}
                  onChange={(e) => setModify({ ...modify, staffAdjustmentNote: e.target.value })}
                />
              </label>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                onClick={async () => {
                  try {
                    const result = await previewReservationModification(id, { checkIn: modify.checkIn, checkOut: modify.checkOut });
                    setPreview(result);
                    setConflict(null);
                  } catch (err) {
                    await handleConflict(err);
                  }
                }}
              >
                Preview modification
              </button>
              <button
                type="button"
                className="admin-primary-button"
                disabled={!preview}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await applyReservationModification(id, {
                      checkIn: modify.checkIn,
                      checkOut: modify.checkOut,
                      priceDecision: modify.priceDecision,
                      staffAdjustmentNote: modify.staffAdjustmentNote || undefined,
                      expectedVersion: reservation.version,
                      confirm: true,
                      idempotencyKey: `modify-${id}-${modify.checkIn}-${modify.checkOut}-${reservation.version}`,
                    });
                    setPreview(null);
                    await load();
                  } catch (err) {
                    await handleConflict(err);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Apply modification
              </button>
            </div>
            {preview ? (
              <p className="text-sm mt-3">
                Proposed stay {preview.proposed.checkIn} to {preview.proposed.checkOut}. Historical total remains unchanged.
              </p>
            ) : null}
          </AdminCard>

          <AdminCard>
            <h2 className="admin-detail-section-title mb-3">Internal notes</h2>
            <p className="text-sm whitespace-pre-wrap">{reservation.internalNotes || "No internal notes recorded."}</p>
            <form
              className="mt-3 grid gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                try {
                  await appendReservationNote(id, { note, expectedVersion: reservation.version });
                  setNote("");
                  setConflict(null);
                  await load();
                } catch (err) {
                  await handleConflict(err);
                }
              }}
            >
              <textarea className="admin-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add an internal note" />
              <button type="submit" className="admin-btn admin-btn-secondary">
                Add note
              </button>
            </form>
          </AdminCard>

          <AdminCard>
            <h2 className="admin-detail-section-title mb-3">Activity history</h2>
            {detail.events.length === 0 ? (
              <p className="text-sm">No reservation events recorded.</p>
            ) : (
              <ul className="space-y-2">
                {detail.events.map((event) => (
                  <li key={event.id} className="text-sm">
                    <strong>{event.type}</strong> · {event.createdAt || "Not recorded"}
                    {event.fromStatus || event.toStatus ? ` · ${event.fromStatus || "—"} → ${event.toStatus || "—"}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>

          <NotificationHistoryPanel notifications={reservation.notifications || []} onChanged={load} />

          <GuestWhatsAppComposer booking={booking} />
        </div>
      </div>

      {pendingStatus ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 md:items-center" role="dialog" aria-modal="true" aria-labelledby="status-confirm-title">
          <div className="admin-ops-card w-full max-w-md p-5">
            <h2 id="status-confirm-title" className="admin-detail-section-title">
              Confirm status change
            </h2>
            <p className="text-sm mt-2">
              Change this reservation from {reservation.status} to {pendingStatus}? Payment status stays independent.
            </p>
            {conflict ? (
              <p className="text-sm mt-2" role="alert">
                {conflict}
              </p>
            ) : null}
            {DESTRUCTIVE.has(pendingStatus) ? (
              <label className="admin-field-label mt-3">
                Reason
                <textarea className="admin-input" value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setPendingStatus(null)}>
                Keep current status
              </button>
              <button type="button" className="admin-primary-button" disabled={saving} onClick={() => void confirmTransition()}>
                Confirm change
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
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
