"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminButton } from "@/components/admin/ui/AdminButton";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { fetchSeasonalRate, saveSeasonalRate } from "@/lib/admin/dynamic-pricing-client";
import { fetchRatePlanCatalog, fetchRatePlans } from "@/lib/admin/rate-plan-client";

export function SeasonalRateEditorPage({ seasonId }: { seasonId?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(Boolean(seasonId));
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rooms, setRooms] = useState<Array<{ id: string; name: string }>>([]);
  const [plans, setPlans] = useState<Array<{ id: string; publicName: string }>>([]);
  const [villa, setVilla] = useState<{ id: string; name: string } | null>(null);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState({
    name: "",
    code: "",
    startDate: "",
    endDate: "",
    applicableRoomTypeIds: [] as string[],
    applicableRatePlanIds: [] as string[],
    appliesToEntireVilla: false,
    villaConfigurationId: "",
    adjustmentType: "fixed_nightly",
    adjustmentDirection: "increase",
    amountMajor: "",
    percent: "",
    currency: "USD",
    priority: "10",
    lifecycleStatus: "draft",
    internalNotes: "",
  });

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [catalog, list] = await Promise.all([fetchRatePlanCatalog(), fetchRatePlans({ lifecycleStatus: "all" })]);
        if (!active) return;
        setRooms(catalog.rooms || []);
        setVilla(catalog.villa || null);
        setPlans(list.plans || []);
        if (seasonId) {
          const detail = await fetchSeasonalRate(seasonId);
          if (!active) return;
          const season = detail.season;
          setVersion(season.version);
          setForm({
            name: season.name,
            code: season.code,
            startDate: season.startDate,
            endDate: season.endDate,
            applicableRoomTypeIds: season.applicableRoomTypeIds,
            applicableRatePlanIds: season.applicableRatePlanIds,
            appliesToEntireVilla: season.appliesToEntireVilla,
            villaConfigurationId: season.villaConfigurationId || "",
            adjustmentType: season.adjustmentType,
            adjustmentDirection: season.adjustmentDirection || "increase",
            amountMajor: season.amountMajor != null ? String(season.amountMajor) : "",
            percent: season.percent != null ? String(season.percent) : "",
            currency: season.currency,
            priority: String(season.priority),
            lifecycleStatus: season.lifecycleStatus,
            internalNotes: season.internalNotes || "",
          });
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load season.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [seasonId]);

  const save = async (lifecycleStatus = form.lifecycleStatus) => {
    setBusy(true);
    setError(null);
    setConflict(null);
    try {
      const payload = {
        ...form,
        lifecycleStatus,
        priority: Number(form.priority),
        amountMajor: form.amountMajor ? Number(form.amountMajor) : undefined,
        percent: form.percent ? Number(form.percent) : undefined,
        villaConfigurationId: form.appliesToEntireVilla ? form.villaConfigurationId || villa?.id || null : null,
        version: seasonId ? version : undefined,
      };
      const result = await saveSeasonalRate(payload, seasonId);
      router.push(`/admin/rates/seasons/${result.season.id}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to save season.";
      if (/overlap|priority|conflict/i.test(message)) setConflict(message);
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <AdminLoadingSkeleton />;
  if (error && seasonId && !form.name) return <AdminErrorState message={error} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Rates & Availability"
        title={seasonId ? "Edit seasonal rate" : "Create seasonal rate"}
        subtitle="Use synthetic or owner-approved dates only. Equal-priority overlaps are rejected."
        backHref="/admin/rates/seasons"
        backLabel="Seasonal rates"
      />
      {conflict ? (
        <div className="rate-plan-notice" data-testid="season-overlap-conflict" style={{ borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b" }}>
          {conflict}
        </div>
      ) : null}
      {error && !conflict ? <p className="text-sm" style={{ color: "var(--ops-danger)" }}>{error}</p> : null}
      <article className="admin-ops-card p-4 md:p-5 grid gap-3 md:grid-cols-2" data-testid="seasonal-rate-editor">
        <label className="admin-field-label">Season name<input className="admin-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="admin-field-label">Internal code<input className="admin-input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
        <label className="admin-field-label">Start date<input className="admin-input" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label>
        <label className="admin-field-label">End date<input className="admin-input" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></label>
        <label className="admin-field-label">Adjustment type
          <select className="admin-input" value={form.adjustmentType} onChange={(e) => setForm({ ...form, adjustmentType: e.target.value })}>
            <option value="fixed_nightly">Fixed nightly rate</option>
            <option value="percent">Percentage adjustment</option>
            <option value="fixed_amount">Fixed amount adjustment</option>
          </select>
        </label>
        {form.adjustmentType !== "fixed_nightly" ? (
          <label className="admin-field-label">Direction
            <select className="admin-input" value={form.adjustmentDirection} onChange={(e) => setForm({ ...form, adjustmentDirection: e.target.value })}>
              <option value="increase">Increase</option>
              <option value="decrease">Decrease</option>
            </select>
          </label>
        ) : null}
        {form.adjustmentType === "percent" ? (
          <label className="admin-field-label">Percent<input className="admin-input" value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} /></label>
        ) : (
          <label className="admin-field-label">Season amount<input className="admin-input" value={form.amountMajor} onChange={(e) => setForm({ ...form, amountMajor: e.target.value })} /></label>
        )}
        <label className="admin-field-label">Currency
          <select className="admin-input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
            <option value="USD">USD</option>
            <option value="LKR">LKR</option>
          </select>
        </label>
        <label className="admin-field-label">Priority<input className="admin-input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} /></label>
        <label className="admin-field-label">Status
          <select className="admin-input" value={form.lifecycleStatus} onChange={(e) => setForm({ ...form, lifecycleStatus: e.target.value })}>
            <option value="draft">Draft</option>
            <option value="active">Active configuration</option>
            <option value="inactive">Inactive</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <fieldset className="md:col-span-2">
          <legend className="admin-field-label">Room types</legend>
          <div className="flex flex-wrap gap-2">
            {rooms.map((room) => (
              <label key={room.id} className="text-sm flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={form.applicableRoomTypeIds.includes(room.id)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      applicableRoomTypeIds: e.target.checked
                        ? [...form.applicableRoomTypeIds, room.id]
                        : form.applicableRoomTypeIds.filter((id) => id !== room.id),
                    })
                  }
                />
                {room.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <input
            type="checkbox"
            checked={form.appliesToEntireVilla}
            onChange={(e) => setForm({ ...form, appliesToEntireVilla: e.target.checked, villaConfigurationId: villa?.id || "" })}
          />
          Applies to entire villa
        </label>
        <fieldset className="md:col-span-2">
          <legend className="admin-field-label">Rate plans (empty = all applicable plans)</legend>
          <div className="flex flex-wrap gap-2">
            {plans.map((plan) => (
              <label key={plan.id} className="text-sm flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={form.applicableRatePlanIds.includes(plan.id)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      applicableRatePlanIds: e.target.checked
                        ? [...form.applicableRatePlanIds, plan.id]
                        : form.applicableRatePlanIds.filter((id) => id !== plan.id),
                    })
                  }
                />
                {plan.publicName}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="admin-field-label md:col-span-2">Internal notes
          <textarea className="admin-input" value={form.internalNotes} onChange={(e) => setForm({ ...form, internalNotes: e.target.value })} />
        </label>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <AdminButton loading={busy} onClick={() => void save()}>Save season</AdminButton>
          <AdminButton variant="secondary" loading={busy} onClick={() => void save("active")}>Save and activate configuration</AdminButton>
        </div>
      </article>
    </div>
  );
}
