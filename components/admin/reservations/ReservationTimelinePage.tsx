"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminEmptyState } from "@/components/admin/ui/AdminEmptyState";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import {
  applyReservationModification,
  previewReservationModification,
  ReservationRequestError,
} from "@/lib/admin/reservation-client";
import { fetchReservationTimeline } from "@/lib/admin/reservation-timeline-client";

type View = "day" | "week" | "multiweek";

type Bar = {
  id: string;
  reservationId: string | null;
  kind: string;
  status: string;
  displayState: string;
  color: string;
  guestName: string | null;
  reference: string | null;
  source: string | null;
  checkIn: string;
  checkOut: string;
  startIndex: number;
  span: number;
  lane: number;
  arrival: boolean;
  departure: boolean;
  assignmentLabel: string;
  simulated: boolean;
};

type Row = {
  id: string;
  kind: string;
  label: string;
  mappingState: string;
  simulated: boolean;
  liveAuthority: boolean;
  roomTypeId: string | null;
  bars: Bar[];
};

type TimelinePayload = {
  timezone: string;
  today: string;
  startDate: string;
  endDate: string;
  view: View;
  dates: string[];
  notice: string;
  rangeToken: string;
  inventoryV2Enabled: boolean;
  inventoryAuthority: string;
  simulation: boolean;
  rooms: Array<{ id: string; name: string }>;
  legend: Array<{ state: string; label: string; color: string }>;
  actions: {
    canCreateBooking: boolean;
    canMove: boolean;
    canChangeDates: boolean;
    moveDisabledReason: string | null;
  };
  rows: Row[];
};

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function viewDays(view: View) {
  if (view === "day") return 1;
  if (view === "week") return 7;
  return 14;
}

function weekdayLabel(dateKey: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone }).format(new Date(`${dateKey}T12:00:00.000Z`));
}

export function ReservationTimelinePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestSeq = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TimelinePayload | null>(null);
  const [view, setView] = useState<View>((searchParams.get("view") as View) || "multiweek");
  const [startDate, setStartDate] = useState(searchParams.get("startDate") || "");
  const [roomTypeId, setRoomTypeId] = useState(searchParams.get("roomTypeId") || "");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [source, setSource] = useState(searchParams.get("source") || "");
  const [q, setQ] = useState(searchParams.get("q") || "");
  const [selected, setSelected] = useState<Bar | null>(null);
  const [createDate, setCreateDate] = useState<string | null>(null);
  const [modify, setModify] = useState({ checkIn: "", checkOut: "" });
  const [conflict, setConflict] = useState<string | null>(null);
  const [previewOk, setPreviewOk] = useState(false);
  const [priceDecision, setPriceDecision] = useState<"keep_original_snapshot" | "record_staff_adjustment">(
    "keep_original_snapshot"
  );
  const [staffAdjustmentNote, setStaffAdjustmentNote] = useState("");
  const [saving, setSaving] = useState(false);

  const query = useMemo(
    () => ({
      startDate: startDate || undefined,
      view,
      roomTypeId: roomTypeId || undefined,
      status: status || undefined,
      source: source || undefined,
      q: q || undefined,
    }),
    [startDate, view, roomTypeId, status, source, q]
  );

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const payload = (await fetchReservationTimeline(query)) as TimelinePayload;
      if (seq !== requestSeq.current) return;
      setData(payload);
      setStartDate(payload.startDate);
      setError(null);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setError((err as Error).message);
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    let active = true;
    const seq = ++requestSeq.current;
    void (async () => {
      try {
        const payload = (await fetchReservationTimeline(query)) as TimelinePayload;
        if (!active || seq !== requestSeq.current) return;
        setData(payload);
        setStartDate(payload.startDate);
        setError(null);
      } catch (err) {
        if (!active || seq !== requestSeq.current) return;
        setError((err as Error).message);
      } finally {
        if (active && seq === requestSeq.current) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [query]);

  const shift = (direction: -1 | 1) => {
    const base = data?.startDate || startDate;
    if (!base) return;
    setStartDate(addDays(base, viewDays(view) * direction));
  };

  const openCreate = (dateKey: string, roomId?: string) => {
    const checkOut = addDays(dateKey, 1);
    const params = new URLSearchParams({ checkIn: dateKey, checkOut });
    if (roomId) params.set("roomTypeId", roomId);
    router.push(`/admin/reservations/new?${params.toString()}`);
  };

  const previewMove = async () => {
    if (!selected?.reservationId) return;
    try {
      setSaving(true);
      setConflict(null);
      await previewReservationModification(selected.reservationId, modify);
      setPreviewOk(true);
    } catch (err) {
      setPreviewOk(false);
      setConflict(err instanceof ReservationRequestError ? err.message : (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const applyMove = async () => {
    if (!selected?.reservationId) return;
    try {
      setSaving(true);
      setConflict(null);
      const detail = (await fetch(`/api/admin/reservations/${selected.reservationId}`, { cache: "no-store" }).then((res) =>
        res.json()
      )) as { reservation?: { version?: number } };
      await applyReservationModification(selected.reservationId, {
        ...modify,
        priceDecision,
        staffAdjustmentNote: priceDecision === "record_staff_adjustment" ? staffAdjustmentNote : undefined,
        expectedVersion: detail.reservation?.version ?? 0,
        idempotencyKey: `timeline-move-${selected.reservationId}-${Date.now()}`,
        confirm: true,
      });
      setSelected(null);
      setPreviewOk(false);
      await load();
    } catch (err) {
      setConflict(err instanceof ReservationRequestError ? err.message : (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <AdminLoadingSkeleton variant="table" rows={8} />;
  if (error && !data) return <AdminErrorState title="Failed to load reservation calendar" message={error} />;
  if (!data) {
    return <AdminEmptyState icon={CalendarDays} title="No calendar data" description="The reservation timeline is empty." />;
  }

  const hasBars = data.rows.some((row) => row.bars.length > 0);

  return (
    <div className="reservation-timeline-page">
      <AdminPageHeader
        kicker="Reservations"
        title="Reservation calendar"
        subtitle="Operational stay timeline. This is separate from the Rates & Availability Calendar."
      />

      <p className="text-sm" data-testid="timeline-notice">
        {data.notice}
      </p>
      {data.actions.moveDisabledReason ? <p className="text-sm">{data.actions.moveDisabledReason}</p> : null}

      <div className="calendar-toolbar-row">
        <button type="button" className="admin-btn admin-btn-secondary" onClick={() => shift(-1)} aria-label="Previous range">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setStartDate(data.today)}>
          Today
        </button>
        <button type="button" className="admin-btn admin-btn-secondary" onClick={() => shift(1)} aria-label="Next range">
          <ChevronRight className="h-4 w-4" />
        </button>
        <label>
          View
          <select className="admin-input" value={view} onChange={(event) => setView(event.target.value as View)}>
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="multiweek">Multi-week</option>
          </select>
        </label>
        <label>
          Start date
          <input className="admin-input" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <label>
          Room type
          <select className="admin-input" value={roomTypeId} onChange={(event) => setRoomTypeId(event.target.value)}>
            <option value="">All room types</option>
            {data.rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select className="admin-input" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="checked_in">Checked in</option>
          </select>
        </label>
        <label>
          Source
          <select className="admin-input" value={source} onChange={(event) => setSource(event.target.value)}>
            <option value="">All sources</option>
            <option value="walk_in">Walk-in</option>
            <option value="telephone">Telephone</option>
            <option value="website">Direct website</option>
            <option value="booking_com">Booking.com</option>
            <option value="travel_agent">Travel agent</option>
          </select>
        </label>
        <label>
          Search
          <input className="admin-input" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Guest or reference" />
        </label>
      </div>

      <div className="timeline-legend" data-testid="timeline-legend">
        {data.legend.map((item) => (
          <span key={item.state} className={`timeline-legend-item is-${item.color}`}>
            {item.label}
          </span>
        ))}
      </div>

      {error ? <AdminErrorState title="Calendar refresh failed" message={error} /> : null}

      {!hasBars ? (
        <AdminEmptyState
          icon={CalendarDays}
          title="No stays in this range"
          description="No pending, confirmed or checked-in reservations overlap the selected dates."
        />
      ) : null}

      <div className="calendar-scroll reservation-timeline-scroll">
        <div
          className="reservation-timeline-grid"
          style={{ gridTemplateColumns: `16rem repeat(${data.dates.length}, minmax(4.6rem, 1fr))` }}
        >
          <div className="timeline-corner">Stay / unit</div>
          {data.dates.map((dateKey) => (
            <div key={dateKey} className={`timeline-date ${dateKey === data.today ? "is-today" : ""}`}>
              <strong>{weekdayLabel(dateKey, data.timezone)}</strong>
              <span>{dateKey.slice(5)}</span>
            </div>
          ))}

          {data.rows.map((row) => (
            <TimelineRow
              key={row.id}
              row={row}
              dates={data.dates}
              onOpen={(bar) => {
                setSelected(bar);
                setModify({ checkIn: bar.checkIn, checkOut: bar.checkOut });
                setPreviewOk(false);
                setConflict(null);
              }}
              onCreate={(dateKey) => {
                setCreateDate(dateKey);
                openCreate(dateKey, row.roomTypeId || undefined);
              }}
            />
          ))}
        </div>
      </div>

      <div className="timeline-mobile" data-testid="timeline-mobile">
        {data.rows.map((row) => (
          <section key={`mobile-${row.id}`} className="admin-ops-card p-3">
            <h2 className="text-sm font-semibold">{row.label}</h2>
            {row.bars.length ? (
              row.bars.map((bar) => (
                <button
                  key={bar.id}
                  type="button"
                  className={`timeline-bar is-${bar.color} mt-2`}
                  data-testid={`mobile-stay-${bar.reference || bar.id}`}
                  onClick={() => {
                    setSelected(bar);
                    setModify({ checkIn: bar.checkIn, checkOut: bar.checkOut });
                    setPreviewOk(false);
                    setConflict(null);
                  }}
                >
                  {bar.guestName || bar.reference} · {bar.checkIn} → {bar.checkOut}
                </button>
              ))
            ) : (
              <p className="text-sm mt-2">No stays in this range.</p>
            )}
          </section>
        ))}
      </div>

      {selected ? (
        <div className="calendar-dialog" role="dialog" aria-modal="true" aria-labelledby="timeline-drawer-title">
          <div className="admin-ops-card p-4">
            <h2 id="timeline-drawer-title" className="text-lg font-semibold">
              {selected.guestName || selected.reference || "Stay"}
            </h2>
            <div className="calendar-detail mt-3">
              <div>
                <span>Reference</span>
                <strong>{selected.reference || "Not recorded"}</strong>
              </div>
              <div>
                <span>Status</span>
                <strong>{selected.status}</strong>
              </div>
              <div>
                <span>Stay</span>
                <strong>
                  {selected.checkIn} → {selected.checkOut}
                </strong>
              </div>
              <div>
                <span>Assignment</span>
                <strong>{selected.assignmentLabel}</strong>
              </div>
            </div>
            {selected.reservationId ? (
              <p className="mt-3">
                <Link href={`/admin/reservations/${selected.reservationId}`}>Open reservation details</Link>
              </p>
            ) : null}

            {selected.reservationId && data.actions.canChangeDates ? (
              <div className="mt-4 grid gap-2">
                <label className="admin-field-label">
                  Check-in
                  <input
                    className="admin-input"
                    type="date"
                    value={modify.checkIn}
                    onChange={(event) => setModify((current) => ({ ...current, checkIn: event.target.value }))}
                  />
                </label>
                <label className="admin-field-label">
                  Check-out
                  <input
                    className="admin-input"
                    type="date"
                    value={modify.checkOut}
                    onChange={(event) => setModify((current) => ({ ...current, checkOut: event.target.value }))}
                  />
                </label>
                <label className="admin-field-label">
                  Price decision
                  <select
                    className="admin-input"
                    value={priceDecision}
                    onChange={(event) =>
                      setPriceDecision(event.target.value as "keep_original_snapshot" | "record_staff_adjustment")
                    }
                  >
                    <option value="keep_original_snapshot">Keep original pricing snapshot</option>
                    <option value="record_staff_adjustment">Record staff adjustment</option>
                  </select>
                </label>
                {priceDecision === "record_staff_adjustment" ? (
                  <label className="admin-field-label">
                    Staff adjustment note
                    <input
                      className="admin-input"
                      value={staffAdjustmentNote}
                      onChange={(event) => setStaffAdjustmentNote(event.target.value)}
                    />
                  </label>
                ) : null}
                {conflict ? (
                  <div className="calendar-conflict" role="alert">
                    {conflict}
                  </div>
                ) : null}
                {previewOk ? <p className="text-sm">Preview succeeded. Confirm to apply the date change.</p> : null}
                <div className="flex gap-2">
                  <button type="button" className="admin-btn admin-btn-secondary" disabled={saving} onClick={() => void previewMove()}>
                    Preview date change
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn-primary"
                    disabled={saving || !previewOk}
                    onClick={() => void applyMove()}
                  >
                    Confirm date change
                  </button>
                </div>
              </div>
            ) : null}

            <button type="button" className="admin-btn admin-btn-secondary mt-4" onClick={() => setSelected(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {createDate ? <span className="sr-only">{createDate}</span> : null}
    </div>
  );
}

function TimelineRow({
  row,
  dates,
  onOpen,
  onCreate,
}: {
  row: Row;
  dates: string[];
  onOpen: (bar: Bar) => void;
  onCreate: (dateKey: string) => void;
}) {
  const laneCount = Math.max(1, ...row.bars.map((bar) => bar.lane + 1));
  return (
    <>
      <div className={`timeline-row-label ${row.simulated ? "is-simulated" : ""} ${row.mappingState === "unmapped" ? "is-unmapped" : ""}`}>
        {row.label}
      </div>
      <div className="timeline-row-track" style={{ gridColumn: `2 / span ${dates.length}`, minHeight: `${laneCount * 2.4}rem` }}>
        {dates.map((dateKey) => (
          <button
            key={`${row.id}-${dateKey}`}
            type="button"
            className="timeline-cell"
            aria-label={`Create reservation on ${dateKey}`}
            onClick={() => onCreate(dateKey)}
          />
        ))}
        {row.bars.map((bar) => (
          <button
            key={bar.id}
            type="button"
            className={`timeline-bar is-${bar.color}`}
            data-testid={`timeline-bar-${bar.displayState}`}
            title={`${bar.guestName || bar.reference || "Stay"}${bar.arrival ? " · Arr" : ""}${bar.departure ? " · Dep" : ""}`}
            style={{
              left: `calc(${(bar.startIndex / dates.length) * 100}% + 0.15rem)`,
              width: `calc(${(bar.span / dates.length) * 100}% - 0.3rem)`,
              top: `${bar.lane * 2.2 + 0.2}rem`,
            }}
            onClick={(event) => {
              event.stopPropagation();
              onOpen(bar);
            }}
          >
            {bar.guestName || bar.reference}
            {bar.arrival ? " · Arr" : ""}
            {bar.departure ? " · Dep" : ""}
          </button>
        ))}
      </div>
    </>
  );
}
