"use client";

import { useEffect, useState } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminButton } from "@/components/admin/ui/AdminButton";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { fetchDailyOverrides, removeDailyOverride, saveDailyOverride } from "@/lib/admin/dynamic-pricing-client";
import { fetchRatePlanCatalog, fetchRatePlans, previewPricingRequest } from "@/lib/admin/rate-plan-client";
import { formatMinorMoney } from "@/lib/admin/format";

export function DailyOverridesPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rooms, setRooms] = useState<Array<{ id: string; name: string }>>([]);
  const [plans, setPlans] = useState<Array<{ id: string; publicName: string }>>([]);
  const [overrides, setOverrides] = useState<Array<{ id: string; dateKey: string; amountMinor: number; currency: string; ratePlanId: string }>>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [form, setForm] = useState({
    roomTypeId: "",
    ratePlanId: "",
    dateKey: "",
    startDate: "",
    endDate: "",
    amountMajor: "180",
    currency: "USD",
    confirmBulk: false,
    mode: "single",
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalog, planList, list] = await Promise.all([
        fetchRatePlanCatalog(),
        fetchRatePlans({ lifecycleStatus: "all" }),
        fetchDailyOverrides(),
      ]);
      setRooms(catalog.rooms || []);
      setPlans(planList.plans || []);
      setOverrides(list.overrides || []);
      setForm((current) => ({
        ...current,
        roomTypeId: current.roomTypeId || catalog.rooms?.[0]?.id || "",
        ratePlanId: current.ratePlanId || planList.plans?.[0]?.id || "",
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load daily overrides.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [catalog, planList, list] = await Promise.all([
          fetchRatePlanCatalog(),
          fetchRatePlans({ lifecycleStatus: "all" }),
          fetchDailyOverrides(),
        ]);
        if (!active) return;
        setRooms(catalog.rooms || []);
        setPlans(planList.plans || []);
        setOverrides(list.overrides || []);
        setForm((current) => ({
          ...current,
          roomTypeId: current.roomTypeId || catalog.rooms?.[0]?.id || "",
          ratePlanId: current.ratePlanId || planList.plans?.[0]?.id || "",
        }));
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load daily overrides.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveDailyOverride({
        roomTypeId: form.roomTypeId,
        ratePlanId: form.ratePlanId,
        dateKey: form.mode === "single" ? form.dateKey : undefined,
        startDate: form.mode === "range" ? form.startDate : undefined,
        endDate: form.mode === "range" ? form.endDate : undefined,
        amountMajor: Number(form.amountMajor),
        currency: form.currency,
        confirmBulk: form.mode === "range" ? form.confirmBulk : false,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save override.");
    } finally {
      setBusy(false);
    }
  };

  const previewPrice = async () => {
    setBusy(true);
    setError(null);
    try {
      const checkIn = form.mode === "single" ? form.dateKey : form.startDate;
      const end = form.mode === "single" ? form.dateKey : form.endDate;
      const checkOutDate = new Date(`${end}T00:00:00.000Z`);
      checkOutDate.setUTCDate(checkOutDate.getUTCDate() + 1);
      const result = await previewPricingRequest({
        accommodation: { kind: "room_type", roomTypeId: form.roomTypeId },
        checkIn,
        checkOut: checkOutDate.toISOString().slice(0, 10),
        bookingDate: checkIn,
        guests: 2,
        adults: 2,
        children: 0,
        currency: form.currency,
        ratePlanIds: [form.ratePlanId],
      });
      const row = result.results?.[0];
      const night = row?.nightlyBreakdown?.[0];
      setPreview(night ? `${night.dateKey}: ${formatMinorMoney(night.finalNightlyMinor, form.currency)} (${night.source})` : "No preview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <AdminLoadingSkeleton />;
  if (error && !rooms.length) return <AdminErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Rates & Availability"
        title="Daily Overrides"
        subtitle="Date-specific rates by room type and rate plan. The full availability calendar belongs to a later phase."
      />
      <div className="rate-plan-notice">Daily overrides replace seasonal, weekend and rate-plan amounts for the selected night.</div>
      {error ? <p className="text-sm" style={{ color: "var(--ops-danger)" }}>{error}</p> : null}
      <article className="admin-ops-card p-4 md:p-5 grid gap-3 md:grid-cols-2" data-testid="daily-override-form">
        <label className="admin-field-label">Room type
          <select className="admin-input" value={form.roomTypeId} onChange={(e) => setForm({ ...form, roomTypeId: e.target.value })}>
            {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>
        <label className="admin-field-label">Rate plan
          <select className="admin-input" value={form.ratePlanId} onChange={(e) => setForm({ ...form, ratePlanId: e.target.value })}>
            {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.publicName}</option>)}
          </select>
        </label>
        <label className="admin-field-label">Mode
          <select className="admin-input" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
            <option value="single">Single date</option>
            <option value="range">Date range</option>
          </select>
        </label>
        {form.mode === "single" ? (
          <label className="admin-field-label">Override date<input className="admin-input" type="date" value={form.dateKey} onChange={(e) => setForm({ ...form, dateKey: e.target.value })} /></label>
        ) : (
          <>
            <label className="admin-field-label">Start date<input className="admin-input" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label>
            <label className="admin-field-label">End date<input className="admin-input" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.confirmBulk} onChange={(e) => setForm({ ...form, confirmBulk: e.target.checked })} />
              Confirm bulk update
            </label>
          </>
        )}
        <label className="admin-field-label">Fixed nightly rate<input className="admin-input" value={form.amountMajor} onChange={(e) => setForm({ ...form, amountMajor: e.target.value })} /></label>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <AdminButton loading={busy} onClick={() => void save()}>Save override</AdminButton>
          <AdminButton variant="secondary" loading={busy} onClick={() => void previewPrice()}>Preview effective price</AdminButton>
        </div>
        {preview ? <p data-testid="override-preview">{preview}</p> : null}
      </article>
      <div className="rate-plan-table-wrap keep-on-mobile admin-ops-card" data-testid="daily-override-list">
        <table className="rate-plan-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Amount</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {overrides.map((item) => (
              <tr key={item.id}>
                <td>{item.dateKey}</td>
                <td>{formatMinorMoney(item.amountMinor, item.currency)}</td>
                <td>
                  <AdminButton variant="secondary" onClick={() => void removeDailyOverride({ id: item.id }).then(load)}>
                    Remove override
                  </AdminButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
