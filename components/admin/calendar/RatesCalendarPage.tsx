"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminButton } from "@/components/admin/ui/AdminButton";
import { AdminCard } from "@/components/admin/ui/AdminCard";
import { AdminEmptyState } from "@/components/admin/ui/AdminEmptyState";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { formatMinorMoney } from "@/lib/admin/format";
import {
  applyBulkRates,
  fetchCalendar,
  fetchCalendarHistory,
  previewBulkRates,
  previewCalendarCell,
  removeCalendarOverride,
  saveCalendarOverride,
  saveRestriction,
} from "@/lib/admin/calendar-client";
import { RatePlanRequestError } from "@/lib/admin/rate-plan-client";

type View = "7" | "14" | "28" | "month";

type RateCell = {
  dateKey: string;
  roomTypeId: string | null;
  villaConfigurationId: string | null;
  ratePlanId: string;
  ratePlanName: string;
  currency: string;
  baseAmountMinor?: number;
  parentRateMinor?: number | null;
  seasonalAdjustment?: string | null;
  weekendAdjustment?: string | null;
  dailyOverrideMinor?: number | null;
  dailyOverrideId?: string | null;
  dailyOverrideVersion?: number | null;
  effectiveAmountMinor?: number;
  source?: string;
  sourceLabel?: string;
  rounding?: string;
  explanation?: string[];
  error?: string;
};

type Group = {
  kind: "room_type" | "entire_villa";
  id: string;
  name: string;
  inventory: Array<Record<string, unknown>>;
  rates: Array<{ ratePlanId: string; ratePlanName: string; cells: RateCell[] }>;
  restrictions: Array<{
    minStay: number | null;
    maxStay: number | null;
    closedToArrival: boolean;
    closedToDeparture: boolean;
    stopSell: boolean;
    source: string;
    explanation: string;
  }>;
  mappingApproved?: boolean;
};

type CalendarPayload = {
  timezone: string;
  today: string;
  startDate: string;
  endDate: string;
  view: View;
  dates: string[];
  notice: string;
  inventoryV2Enabled?: boolean;
  fingerprint: string;
  groups: Group[];
  rooms: Array<{ id: string; name: string }>;
  ratePlans: Array<{ id: string; name: string }>;
  villa: { id: string; name: string; mappingApproved: boolean; includedUnitIds: string[] } | null;
};

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekdayLabel(dateKey: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${dateKey}T12:00:00.000Z`));
}

function isWeekend(dateKey: string) {
  const day = new Date(`${dateKey}T12:00:00.000Z`).getUTCDay();
  return day === 5 || day === 6;
}

export function RatesCalendarPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CalendarPayload | null>(null);
  const [view, setView] = useState<View>("14");
  const [startDate, setStartDate] = useState("");
  const [roomTypeId, setRoomTypeId] = useState("");
  const [ratePlanId, setRatePlanId] = useState("");
  const [villaOnly, setVillaOnly] = useState(false);
  const [showRestrictions, setShowRestrictions] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<RateCell | null>(null);
  const [detail, setDetail] = useState<RateCell | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [overrideAmount, setOverrideAmount] = useState("180");
  const [overrideReason, setOverrideReason] = useState("");
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [selectedPlans, setSelectedPlans] = useState<string[]>([]);
  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [bulkOp, setBulkOp] = useState("increase_percent");
  const [bulkPercent, setBulkPercent] = useState("10");
  const [bulkAmount, setBulkAmount] = useState("150");
  const [bulkPreview, setBulkPreview] = useState<Record<string, unknown> | null>(null);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);
  const [restrictionForm, setRestrictionForm] = useState({
    minStay: "3",
    maxStay: "",
    closedToArrival: false,
    closedToDeparture: false,
    stopSell: false,
    startDate: "",
    endDate: "",
    roomTypeId: "",
    ratePlanId: "",
  });
  const [restrictionMessage, setRestrictionMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [inventoryDate, setInventoryDate] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [mobileDate, setMobileDate] = useState("");
  const [conflict, setConflict] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const payload = (await fetchCalendar({
        view,
        ...(startDate ? { startDate } : {}),
        ...(roomTypeId ? { roomTypeId } : {}),
        ...(ratePlanId ? { ratePlanId } : {}),
        villa: villaOnly ? "true" : "true",
      })) as CalendarPayload;
      setData(payload);
      setStartDate(payload.startDate);
      setMobileDate((current) => (payload.dates.includes(current) ? current : payload.dates[0] || payload.today));
      setExpanded((current) => {
        const next = { ...current };
        for (const group of payload.groups) {
          if (next[group.id] == null) next[group.id] = true;
        }
        return next;
      });
      setError(null);
      setConflict(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load the calendar.");
    } finally {
      setLoading(false);
    }
  }, [view, startDate, roomTypeId, ratePlanId, villaOnly]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const payload = (await fetchCalendar({
          view,
          ...(startDate ? { startDate } : {}),
          ...(roomTypeId ? { roomTypeId } : {}),
          ...(ratePlanId ? { ratePlanId } : {}),
          villa: "true",
        })) as CalendarPayload;
        if (!active) return;
        setData(payload);
        setStartDate(payload.startDate);
        setMobileDate((current) => (payload.dates.includes(current) ? current : payload.dates[0] || payload.today));
        setExpanded((current) => {
          const next = { ...current };
          for (const group of payload.groups) {
            if (next[group.id] == null) next[group.id] = true;
          }
          return next;
        });
        setError(null);
        setConflict(null);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load the calendar.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [view, startDate, roomTypeId, ratePlanId, villaOnly]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const visibleGroups = useMemo(() => {
    if (!data) return [];
    return data.groups.filter((group) => {
      if (villaOnly) return group.kind === "entire_villa";
      if (roomTypeId) return group.id === roomTypeId || group.kind === "entire_villa";
      return true;
    });
  }, [data, roomTypeId, villaOnly]);

  const shift = (direction: -1 | 1) => {
    if (!data) return;
    const days = view === "month" ? 28 : Number(view);
    setStartDate(addDays(data.startDate, days * direction));
  };

  const openCell = async (cell: RateCell) => {
    setSelected(cell);
    setDetail(cell);
    setEditorOpen(true);
    setOverrideAmount(cell.effectiveAmountMinor != null ? String(cell.effectiveAmountMinor / 100) : "180");
    setDirty(true);
    try {
      const preview = await previewCalendarCell({
        dateKey: cell.dateKey,
        roomTypeId: cell.roomTypeId,
        villaConfigurationId: cell.villaConfigurationId,
        ratePlanId: cell.ratePlanId,
        currency: cell.currency,
      });
      setDetail(preview.current);
      setPreviewText(preview.removeExplanation);
    } catch (err) {
      setPreviewText(err instanceof Error ? err.message : "Unable to preview this cell.");
    }
  };

  const saveOverride = async () => {
    if (!selected) return;
    setConflict(null);
    try {
      await saveCalendarOverride({
        dateKey: selected.dateKey,
        roomTypeId: selected.roomTypeId,
        villaConfigurationId: selected.villaConfigurationId,
        ratePlanId: selected.ratePlanId,
        amountMajor: Number(overrideAmount),
        currency: selected.currency,
        reason: overrideReason,
        version: selected.dailyOverrideVersion ?? undefined,
      });
      setDirty(false);
      setEditorOpen(false);
      await load();
    } catch (err) {
      if (err instanceof RatePlanRequestError && err.status === 409) {
        setConflict(err.message);
      } else {
        setConflict(err instanceof Error ? err.message : "Unable to save override.");
      }
    }
  };

  const removeOverride = async () => {
    if (!selected) return;
    try {
      await removeCalendarOverride({
        dateKey: selected.dateKey,
        roomTypeId: selected.roomTypeId,
        villaConfigurationId: selected.villaConfigurationId,
        ratePlanId: selected.ratePlanId,
        currency: selected.currency,
        version: selected.dailyOverrideVersion ?? undefined,
      });
      setDirty(false);
      setEditorOpen(false);
      await load();
    } catch (err) {
      setConflict(err instanceof Error ? err.message : "Unable to remove override.");
    }
  };

  const applyRange = () => {
    if (!data || !rangeStart || !rangeEnd) return;
    const dates = data.dates.filter((date) => date >= rangeStart && date <= rangeEnd);
    setSelectedDates(dates);
  };

  const selectAllVisible = () => {
    if (!data) return;
    setSelectedDates(data.dates);
    setSelectedPlans(data.ratePlans.map((plan) => plan.id));
    setSelectedRooms(data.rooms.map((room) => room.id));
  };

  const runBulkPreview = async () => {
    setBulkMessage(null);
    setConflict(null);
    try {
      const preview = await previewBulkRates({
        roomTypeIds: selectedRooms.length ? selectedRooms : data?.rooms.map((room) => room.id) || [],
        ratePlanIds: selectedPlans.length ? selectedPlans : data?.ratePlans.map((plan) => plan.id) || [],
        dates: selectedDates,
        operation: bulkOp,
        percent: bulkOp.includes("percent") ? Number(bulkPercent) : undefined,
        amountMajor: bulkOp === "set_fixed" || bulkOp.includes("amount") ? Number(bulkAmount) : undefined,
        currency: "USD",
      });
      setBulkPreview(preview);
    } catch (err) {
      setBulkMessage(err instanceof Error ? err.message : "Unable to preview bulk update.");
    }
  };

  const confirmBulk = async () => {
    if (!bulkPreview) return;
    try {
      const result = await applyBulkRates({
        roomTypeIds: selectedRooms.length ? selectedRooms : data?.rooms.map((room) => room.id) || [],
        ratePlanIds: selectedPlans.length ? selectedPlans : data?.ratePlans.map((plan) => plan.id) || [],
        dates: selectedDates,
        operation: bulkOp,
        percent: bulkOp.includes("percent") ? Number(bulkPercent) : undefined,
        amountMajor: bulkOp === "set_fixed" || bulkOp.includes("amount") ? Number(bulkAmount) : undefined,
        currency: "USD",
        previewFingerprint: bulkPreview.fingerprint,
        idempotencyKey: `calendar-bulk-${Date.now()}`,
        confirm: true,
      });
      setBulkPreview(null);
      await load();
      setBulkMessage(`Bulk update applied to ${result.applied} records.`);
    } catch (err) {
      if (err instanceof RatePlanRequestError && err.status === 409) {
        setConflict(err.message);
      } else {
        setBulkMessage(err instanceof Error ? err.message : "Unable to apply bulk update.");
      }
    }
  };

  const saveRestrictions = async () => {
    if (!data) return;
    const roomId = restrictionForm.roomTypeId || selectedRooms[0] || data.rooms[0]?.id;
    const start = restrictionForm.startDate || selectedDates[0] || data.startDate;
    const end = restrictionForm.endDate || selectedDates[selectedDates.length - 1] || data.endDate;
    try {
      await saveRestriction({
        roomTypeId: roomId,
        ratePlanId: restrictionForm.ratePlanId || null,
        startDate: start,
        endDate: end,
        minStay: restrictionForm.minStay ? Number(restrictionForm.minStay) : null,
        maxStay: restrictionForm.maxStay ? Number(restrictionForm.maxStay) : null,
        closedToArrival: restrictionForm.closedToArrival,
        closedToDeparture: restrictionForm.closedToDeparture,
        stopSell: restrictionForm.stopSell,
        lifecycleStatus: "active",
      });
      setRestrictionMessage(`Restrictions saved for ${start} to ${end}.`);
      await load();
    } catch (err) {
      setRestrictionMessage(err instanceof Error ? err.message : "Unable to save restrictions.");
    }
  };

  const loadHistory = async () => {
    const payload = await fetchCalendarHistory();
    setHistory(payload.events || []);
  };

  if (loading && !data) return <AdminLoadingSkeleton rows={8} />;
  if (error && !data) return <AdminErrorState title="Calendar unavailable" message={error} onRetry={() => void load()} />;
  if (!data) {
    return <AdminEmptyState icon={CalendarDays} title="No calendar data" description="Create a room type and rate plan to populate the calendar." />;
  }

  return (
    <div className="rates-calendar-page">
      <AdminPageHeader
        kicker="Rates & Availability"
        title="Rates & Availability Calendar"
        subtitle="Operational rates, restrictions and configured availability by date. This is not the reservation timeline."
      />

      <div className="rate-plan-notice" role="status">
        {data.notice}
      </div>

      {conflict ? (
        <div className="calendar-conflict" role="alert">
          {conflict}{" "}
          <AdminButton variant="secondary" onClick={() => void load()}>
            Refresh and re-preview
          </AdminButton>
        </div>
      ) : null}

      <AdminCard className="calendar-toolbar">
        <div className="calendar-toolbar-row">
          <AdminButton variant="secondary" icon={<ChevronLeft className="h-4 w-4" />} onClick={() => shift(-1)} aria-label="Previous date range">
            Previous
          </AdminButton>
          <AdminButton variant="secondary" onClick={() => setStartDate(data.today)}>
            Today
          </AdminButton>
          <AdminButton variant="secondary" icon={<ChevronRight className="h-4 w-4" />} onClick={() => shift(1)} aria-label="Next date range">
            Next
          </AdminButton>
          <label>
            Date
            <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </label>
          <label>
            View
            <select value={view} onChange={(event) => setView(event.target.value as View)} aria-label="View selector">
              <option value="7">7 days</option>
              <option value="14">14 days</option>
              <option value="28">28 days</option>
              <option value="month">Month</option>
            </select>
          </label>
          <label>
            Room type
            <select value={roomTypeId} onChange={(event) => setRoomTypeId(event.target.value)} aria-label="Room type filter">
              <option value="">All room types</option>
              {data.rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Rate plan
            <select value={ratePlanId} onChange={(event) => setRatePlanId(event.target.value)} aria-label="Rate plan filter">
              <option value="">All rate plans</option>
              {data.ratePlans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </label>
          <label className="calendar-check">
            <input type="checkbox" checked={villaOnly} onChange={(event) => setVillaOnly(event.target.checked)} />
            Entire villa
          </label>
          <label className="calendar-check">
            <input type="checkbox" checked={showRestrictions} onChange={(event) => setShowRestrictions(event.target.checked)} />
            Show restriction rows
          </label>
          <AdminButton variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>
            Refresh
          </AdminButton>
        </div>
      </AdminCard>

      <div className="calendar-desktop">
        <div className="calendar-scroll" tabIndex={0} aria-label="Rates and availability grid">
          <table className="calendar-grid">
            <thead>
              <tr>
                <th className="calendar-sticky-label">Accommodation</th>
                {data.dates.map((dateKey) => (
                  <th key={dateKey} className={dateKey === data.today ? "is-today" : isWeekend(dateKey) ? "is-weekend" : ""}>
                    <div>{dateKey.slice(8)}</div>
                    <div>{weekdayLabel(dateKey)}</div>
                    {isWeekend(dateKey) ? <div>Weekend</div> : null}
                    {dateKey === data.today ? <div>Today</div> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleGroups.map((group) => (
                <GroupRows
                  key={group.id}
                  group={group}
                  dates={data.dates}
                  inventoryV2Enabled={Boolean(data.inventoryV2Enabled)}
                  expanded={expanded[group.id] !== false}
                  showRestrictions={showRestrictions}
                  selectedDates={selectedDates}
                  onToggle={() => setExpanded((current) => ({ ...current, [group.id]: current[group.id] === false }))}
                  onOpenCell={(cell) => void openCell(cell)}
                  onSelectDate={(dateKey) =>
                    setSelectedDates((current) => (current.includes(dateKey) ? current.filter((item) => item !== dateKey) : [...current, dateKey]))
                  }
                  onInspect={(dateKey) => setInventoryDate(dateKey)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="calendar-mobile">
        <label>
          Date
          <select value={mobileDate} onChange={(event) => setMobileDate(event.target.value)} aria-label="Mobile date">
            {data.dates.map((dateKey) => (
              <option key={dateKey} value={dateKey}>
                {dateKey} {weekdayLabel(dateKey)}
              </option>
            ))}
          </select>
        </label>
        {visibleGroups.map((group) => {
          const inventory = group.inventory.find((row) => row.dateKey === mobileDate);
          return (
            <AdminCard key={group.id}>
              <h2>{group.name}</h2>
              <p>
                {data.inventoryV2Enabled
                  ? `Live V2 availability: ${String(inventory?.v2SimulatedAvailable ?? inventory?.remainingSimulated ?? "unverified")}. Configured capacity: ${String(inventory?.configuredCapacity ?? inventory?.includedUnits ?? "—")}.`
                  : `Legacy live availability: ${String(inventory?.legacyLiveAvailable ?? "—")}. Configured capacity: ${String(inventory?.configuredCapacity ?? inventory?.includedUnits ?? "—")}. V2 simulated: ${String(inventory?.v2SimulatedAvailable ?? inventory?.remainingSimulated ?? "unverified")}.`}
              </p>
              {group.rates.map((rate) => {
                const cell = rate.cells.find((item) => item.dateKey === mobileDate);
                if (!cell) return null;
                return (
                  <button key={rate.ratePlanId} type="button" className="calendar-mobile-rate" onClick={() => void openCell(cell)}>
                    <strong>{rate.ratePlanName}</strong>
                    <span>{cell.error || formatMinorMoney(cell.effectiveAmountMinor, cell.currency)}</span>
                    <span>{cell.sourceLabel}</span>
                  </button>
                );
              })}
            </AdminCard>
          );
        })}
      </div>

      <AdminCard>
        <h2>Selection</h2>
        <div className="calendar-toolbar-row">
          <label>
            Range start
            <input type="date" value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} aria-label="Range start" />
          </label>
          <label>
            Range end
            <input type="date" value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} aria-label="Range end" />
          </label>
          <AdminButton variant="secondary" onClick={applyRange}>
            Select date range
          </AdminButton>
          <AdminButton variant="secondary" onClick={selectAllVisible}>
            Select all visible dates
          </AdminButton>
          <AdminButton variant="ghost" onClick={() => setSelectedDates([])}>
            Clear selection
          </AdminButton>
        </div>
        <p>
          Room types: {(selectedRooms.length ? selectedRooms : data.rooms.map((room) => room.id)).length}. Rate plans:{" "}
          {(selectedPlans.length ? selectedPlans : data.ratePlans.map((plan) => plan.id)).length}. Dates: {selectedDates.join(", ") || "none"}.
          Affected nights: {selectedDates.length}.
        </p>
        <div className="calendar-toolbar-row">
          {data.rooms.map((room) => (
            <label key={room.id} className="calendar-check">
              <input
                type="checkbox"
                checked={selectedRooms.includes(room.id)}
                onChange={(event) =>
                  setSelectedRooms((current) => (event.target.checked ? [...current, room.id] : current.filter((id) => id !== room.id)))
                }
              />
              {room.name}
            </label>
          ))}
          {data.ratePlans.map((plan) => (
            <label key={plan.id} className="calendar-check">
              <input
                type="checkbox"
                checked={selectedPlans.includes(plan.id)}
                onChange={(event) =>
                  setSelectedPlans((current) => (event.target.checked ? [...current, plan.id] : current.filter((id) => id !== plan.id)))
                }
              />
              {plan.name}
            </label>
          ))}
        </div>
      </AdminCard>

      <AdminCard>
        <h2>Bulk rate update</h2>
        <div className="calendar-toolbar-row">
          <label>
            Operation
            <select value={bulkOp} onChange={(event) => setBulkOp(event.target.value)} aria-label="Bulk operation">
              <option value="set_fixed">Set fixed nightly amount</option>
              <option value="increase_percent">Increase by percentage</option>
              <option value="decrease_percent">Decrease by percentage</option>
              <option value="increase_amount">Increase by fixed amount</option>
              <option value="decrease_amount">Decrease by fixed amount</option>
              <option value="remove_overrides">Remove daily overrides</option>
            </select>
          </label>
          <label>
            Percent
            <input value={bulkPercent} onChange={(event) => setBulkPercent(event.target.value)} aria-label="Bulk percent" />
          </label>
          <label>
            Amount
            <input value={bulkAmount} onChange={(event) => setBulkAmount(event.target.value)} aria-label="Bulk amount" />
          </label>
          <AdminButton variant="secondary" onClick={() => void runBulkPreview()}>
            Preview bulk update
          </AdminButton>
          <AdminButton onClick={() => void confirmBulk()} disabled={!bulkPreview}>
            Confirm bulk update
          </AdminButton>
        </div>
        {bulkPreview ? (
          <div className="calendar-preview" data-testid="bulk-preview">
            <p>Affected records: {String(bulkPreview.affectedRecords)}. Base: effective rate snapshot at preview time.</p>
            <ul>
              {(bulkPreview.cells as Array<Record<string, unknown>>).slice(0, 12).map((cell, index) => (
                <li key={`${cell.dateKey}-${index}`}>
                  {String(cell.dateKey)} {String(cell.ratePlanName)} current {formatMinorMoney(Number(cell.currentEffectiveMinor), "USD")} proposed{" "}
                  {formatMinorMoney(Number(cell.proposedMinor), "USD")} difference {formatMinorMoney(Number(cell.differenceMinor), "USD")}
                  {cell.existingOverride ? " existing override" : ""}
                </li>
              ))}
            </ul>
            {(bulkPreview.skipped as Array<Record<string, unknown>>)?.length ? (
              <p>Skipped: {(bulkPreview.skipped as Array<{ reason: string }>).map((item) => item.reason).join("; ")}</p>
            ) : null}
          </div>
        ) : null}
        {bulkMessage ? <p role="status">{bulkMessage}</p> : null}
      </AdminCard>

      <AdminCard>
        <h2>Restrictions</h2>
        <div className="calendar-toolbar-row">
          <label>
            Restriction start
            <input
              type="date"
              value={restrictionForm.startDate || selectedDates[0] || data.startDate}
              onChange={(event) => setRestrictionForm((current) => ({ ...current, startDate: event.target.value }))}
              aria-label="Restriction start"
            />
          </label>
          <label>
            Restriction end
            <input
              type="date"
              value={restrictionForm.endDate || selectedDates[selectedDates.length - 1] || data.endDate}
              onChange={(event) => setRestrictionForm((current) => ({ ...current, endDate: event.target.value }))}
              aria-label="Restriction end"
            />
          </label>
          <label>
            Restriction room type
            <select
              value={restrictionForm.roomTypeId || selectedRooms[0] || data.rooms[0]?.id || ""}
              onChange={(event) => setRestrictionForm((current) => ({ ...current, roomTypeId: event.target.value }))}
              aria-label="Restriction room type"
            >
              {data.rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Restriction rate plan
            <select
              value={restrictionForm.ratePlanId}
              onChange={(event) => setRestrictionForm((current) => ({ ...current, ratePlanId: event.target.value }))}
              aria-label="Restriction rate plan"
            >
              <option value="">All rate plans</option>
              {data.ratePlans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Minimum stay
            <input value={restrictionForm.minStay} onChange={(event) => setRestrictionForm((current) => ({ ...current, minStay: event.target.value }))} aria-label="Minimum stay" />
          </label>
          <label>
            Maximum stay
            <input value={restrictionForm.maxStay} onChange={(event) => setRestrictionForm((current) => ({ ...current, maxStay: event.target.value }))} aria-label="Maximum stay" />
          </label>
          <label className="calendar-check">
            <input
              type="checkbox"
              checked={restrictionForm.closedToArrival}
              onChange={(event) => setRestrictionForm((current) => ({ ...current, closedToArrival: event.target.checked }))}
            />
            Closed to arrival
          </label>
          <label className="calendar-check">
            <input
              type="checkbox"
              checked={restrictionForm.closedToDeparture}
              onChange={(event) => setRestrictionForm((current) => ({ ...current, closedToDeparture: event.target.checked }))}
            />
            Closed to departure
          </label>
          <label className="calendar-check">
            <input
              type="checkbox"
              checked={restrictionForm.stopSell}
              onChange={(event) => setRestrictionForm((current) => ({ ...current, stopSell: event.target.checked }))}
            />
            Stop sell
          </label>
          <AdminButton onClick={() => void saveRestrictions()}>Save restrictions</AdminButton>
        </div>
        <p>CTA applies to the check-in date. CTD applies to the check-out date. Stop sell applies to occupied nights. Checkout day is excluded.</p>
        {restrictionMessage ? <p role="status">{restrictionMessage}</p> : null}
      </AdminCard>

      {inventoryDate ? (
        <AdminCard>
          <h2>Inventory breakdown for {inventoryDate}</h2>
          {visibleGroups.map((group) => {
            const row = group.inventory.find((item) => item.dateKey === inventoryDate);
            return (
              <p key={group.id}>
                {group.name}: {data.inventoryV2Enabled ? "live V2" : "legacy live"} {String(data.inventoryV2Enabled ? (row?.v2SimulatedAvailable ?? row?.remainingSimulated ?? "n/a") : (row?.legacyLiveAvailable ?? "n/a"))}, configured {String(row?.configuredCapacity ?? row?.includedUnits ?? "n/a")},
                in service {String(row?.inServiceUnits ?? "n/a")}, out of service {String(row?.outOfServiceUnits ?? "n/a")}, allocations{" "}
                {String(row?.bookingAllocations ?? 0)}, holds {String(row?.pendingHolds ?? 0)}, maintenance {String(row?.maintenanceBlocks ?? 0)}, owner{" "}
                {String(row?.ownerBlocks ?? 0)}, {data.inventoryV2Enabled ? "remaining" : "simulated remaining"} {String(row?.v2SimulatedAvailable ?? row?.remainingSimulated ?? "unverified")}.
                {row?.unmapped || row?.status === "unverified" ? " Unmapped or unverified inventory." : ""}
              </p>
            );
          })}
        </AdminCard>
      ) : null}

      <AdminCard>
        <AdminButton variant="secondary" onClick={() => void loadHistory()}>
          Load change history
        </AdminButton>
        {history.length ? (
          <ul>
            {history.map((event) => (
              <li key={String(event.id)}>
                {String(event.createdAt)} {String(event.action)} {String(event.dateKey || "")}
              </li>
            ))}
          </ul>
        ) : null}
      </AdminCard>

      {editorOpen && selected ? (
        <div className="calendar-dialog" role="dialog" aria-modal="true" aria-label="Rate editor">
          <AdminCard>
            <h2>Rate source details</h2>
            <p>
              {selected.dateKey} · {selected.ratePlanName}
            </p>
            <dl className="calendar-detail">
              <div>
                <dt>Base amount</dt>
                <dd>{formatMinorMoney(detail?.baseAmountMinor, selected.currency)}</dd>
              </div>
              <div>
                <dt>Parent rate</dt>
                <dd>{formatMinorMoney(detail?.parentRateMinor, selected.currency)}</dd>
              </div>
              <div>
                <dt>Seasonal adjustment</dt>
                <dd>{detail?.seasonalAdjustment || "None"}</dd>
              </div>
              <div>
                <dt>Weekend adjustment</dt>
                <dd>{detail?.weekendAdjustment || "None"}</dd>
              </div>
              <div>
                <dt>Daily override</dt>
                <dd>{formatMinorMoney(detail?.dailyOverrideMinor, selected.currency)}</dd>
              </div>
              <div>
                <dt>Effective amount</dt>
                <dd>{formatMinorMoney(detail?.effectiveAmountMinor, selected.currency)}</dd>
              </div>
              <div>
                <dt>Currency</dt>
                <dd>{selected.currency}</dd>
              </div>
              <div>
                <dt>Rounding</dt>
                <dd>{detail?.rounding}</dd>
              </div>
            </dl>
            <h3>Single rate editor</h3>
            <label>
              Override amount
              <input value={overrideAmount} onChange={(event) => setOverrideAmount(event.target.value)} aria-label="Override amount" />
            </label>
            <label>
              Reason
              <input value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} aria-label="Override reason" />
            </label>
            <p>Current effective price {formatMinorMoney(detail?.effectiveAmountMinor, selected.currency)}. Proposed price USD {overrideAmount}.</p>
            {previewText ? <p>{previewText}</p> : null}
            <div className="calendar-toolbar-row">
              <AdminButton
                variant="secondary"
                onClick={() =>
                  void previewCalendarCell({
                    dateKey: selected.dateKey,
                    roomTypeId: selected.roomTypeId,
                    villaConfigurationId: selected.villaConfigurationId,
                    ratePlanId: selected.ratePlanId,
                    amountMajor: Number(overrideAmount),
                    currency: selected.currency,
                  }).then((preview) => setPreviewText(`Proposed ${formatMinorMoney(preview.proposedAmountMinor, selected.currency)}`))
                }
              >
                Preview
              </AdminButton>
              <AdminButton onClick={() => void saveOverride()}>Save override</AdminButton>
              <AdminButton variant="danger" onClick={() => void removeOverride()}>
                Remove override
              </AdminButton>
              <AdminButton
                variant="ghost"
                onClick={() => {
                  setEditorOpen(false);
                  setDirty(false);
                }}
              >
                Cancel
              </AdminButton>
            </div>
          </AdminCard>
        </div>
      ) : null}
    </div>
  );
}

function GroupRows({
  group,
  dates,
  expanded,
  showRestrictions,
  selectedDates,
  onToggle,
  onOpenCell,
  onSelectDate,
  onInspect,
  inventoryV2Enabled,
}: {
  group: Group;
  dates: string[];
  expanded: boolean;
  showRestrictions: boolean;
  selectedDates: string[];
  inventoryV2Enabled: boolean;
  onToggle: () => void;
  onOpenCell: (cell: RateCell) => void;
  onSelectDate: (dateKey: string) => void;
  onInspect: (dateKey: string) => void;
}) {
  return (
    <>
      <tr className="calendar-group-row">
        <th className="calendar-sticky-label">
          <button type="button" onClick={onToggle} aria-expanded={expanded}>
            {expanded ? "Collapse" : "Expand"} {group.name}
          </button>
        </th>
        {dates.map((dateKey) => (
          <td key={dateKey}>
            <button type="button" onClick={() => onInspect(dateKey)}>
              Inspect
            </button>
          </td>
        ))}
      </tr>
      {expanded ? (
        <>
          <tr>
            <th className="calendar-sticky-label">{group.kind === "entire_villa" ? "Shared inventory summary" : "Configured capacity"}</th>
            {dates.map((dateKey) => {
              const row = group.inventory.find((item) => item.dateKey === dateKey);
              return (
                <td key={dateKey}>
                  {group.kind === "entire_villa"
                    ? String(row?.includedUnits ?? 0)
                    : String(row?.configuredCapacity ?? 0)}
                  {row?.unmapped || row?.status === "unverified" ? " Unmapped" : ""}
                </td>
              );
            })}
          </tr>
          <tr>
            <th className="calendar-sticky-label">{group.kind === "entire_villa" ? (inventoryV2Enabled ? "Villa availability" : "Simulated villa availability") : "Available units"}</th>
            {dates.map((dateKey) => {
              const row = group.inventory.find((item) => item.dateKey === dateKey);
              const legacy = row?.legacyLiveAvailable;
              const simulated = row?.v2SimulatedAvailable ?? row?.remainingSimulated;
              return (
                <td key={dateKey}>
                  {inventoryV2Enabled
                    ? simulated == null
                      ? "unverified"
                      : String(simulated)
                    : `Legacy ${legacy == null ? "—" : String(legacy)} · Simulated ${simulated == null ? "unverified" : String(simulated)}`}
                </td>
              );
            })}
          </tr>
          {group.rates.map((rate) => (
            <tr key={rate.ratePlanId}>
              <th className="calendar-sticky-label">{rate.ratePlanName}</th>
              {dates.map((dateKey) => {
                const cell = rate.cells.find((item) => item.dateKey === dateKey);
                return (
                  <td key={dateKey} className={selectedDates.includes(dateKey) ? "is-selected" : ""}>
                    <button
                      type="button"
                      className="calendar-cell"
                      onClick={() => cell && onOpenCell(cell)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && cell) onOpenCell(cell);
                      }}
                    >
                      {cell?.error || formatMinorMoney(cell?.effectiveAmountMinor, cell?.currency)}
                      <span>{cell?.sourceLabel}</span>
                    </button>
                    <button type="button" className="calendar-select" onClick={() => onSelectDate(dateKey)} aria-label={`Select ${dateKey}`}>
                      Select
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
          {showRestrictions ? (
            <>
              <tr>
                <th className="calendar-sticky-label">Minimum stay</th>
                {dates.map((dateKey, index) => (
                  <td key={dateKey}>{group.restrictions[index]?.minStay ?? "—"}</td>
                ))}
              </tr>
              <tr>
                <th className="calendar-sticky-label">Maximum stay</th>
                {dates.map((dateKey, index) => (
                  <td key={dateKey}>{group.restrictions[index]?.maxStay ?? "—"}</td>
                ))}
              </tr>
              <tr>
                <th className="calendar-sticky-label">Stop sell</th>
                {dates.map((dateKey, index) => (
                  <td key={dateKey}>{group.restrictions[index]?.stopSell ? "Stop sell" : "Open"}</td>
                ))}
              </tr>
              <tr>
                <th className="calendar-sticky-label">CTA</th>
                {dates.map((dateKey, index) => (
                  <td key={dateKey}>{group.restrictions[index]?.closedToArrival ? "CTA" : "Open"}</td>
                ))}
              </tr>
              <tr>
                <th className="calendar-sticky-label">CTD</th>
                {dates.map((dateKey, index) => (
                  <td key={dateKey}>{group.restrictions[index]?.closedToDeparture ? "CTD" : "Open"}</td>
                ))}
              </tr>
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}
