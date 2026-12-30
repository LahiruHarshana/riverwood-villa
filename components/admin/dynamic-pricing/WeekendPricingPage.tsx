"use client";

import { useEffect, useState } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminButton } from "@/components/admin/ui/AdminButton";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { fetchWeekendPricing, saveWeekendPricing } from "@/lib/admin/dynamic-pricing-client";

const WEEKDAYS = [
  { id: 0, label: "Sunday" },
  { id: 1, label: "Monday" },
  { id: 2, label: "Tuesday" },
  { id: 3, label: "Wednesday" },
  { id: 4, label: "Thursday" },
  { id: 5, label: "Friday" },
  { id: 6, label: "Saturday" },
];

export function WeekendPricingPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [form, setForm] = useState({
    enabled: false,
    weekdays: [5, 6] as number[],
    adjustmentType: "percent",
    adjustmentDirection: "increase",
    amountMajor: "",
    percent: "10",
    currency: "USD",
    stackingPolicy: "after_season",
    lifecycleStatus: "draft",
    internalNotes: "",
  });

  useEffect(() => {
    void (async () => {
      try {
        const data = await fetchWeekendPricing();
        if (data.weekend) {
          setVersion(data.weekend.version);
          setForm({
            enabled: data.weekend.enabled,
            weekdays: data.weekend.weekdays,
            adjustmentType: data.weekend.adjustmentType,
            adjustmentDirection: data.weekend.adjustmentDirection || "increase",
            amountMajor: data.weekend.amountMajor != null ? String(data.weekend.amountMajor) : "",
            percent: data.weekend.percent != null ? String(data.weekend.percent) : "",
            currency: data.weekend.currency,
            stackingPolicy: data.weekend.stackingPolicy,
            lifecycleStatus: data.weekend.lifecycleStatus,
            internalNotes: data.weekend.internalNotes || "",
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load weekend pricing.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await saveWeekendPricing({
        ...form,
        amountMajor: form.amountMajor ? Number(form.amountMajor) : undefined,
        percent: form.percent ? Number(form.percent) : undefined,
        version,
      });
      setVersion(result.weekend.version);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save weekend pricing.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <AdminLoadingSkeleton />;
  if (error && version == null && !form.percent) return <AdminErrorState message={error} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Rates & Availability"
        title="Weekend Pricing"
        subtitle="Weekdays are interpreted as property-local calendar dates in Asia/Colombo."
      />
      <div className="rate-plan-notice">
        Weekend adjustments apply at most once per night. Daily overrides always win. Choose an explicit stacking policy against seasonal rates.
      </div>
      {error ? <p className="text-sm" style={{ color: "var(--ops-danger)" }}>{error}</p> : null}
      <article className="admin-ops-card p-4 md:p-5 grid gap-3 md:grid-cols-2" data-testid="weekend-pricing-form">
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
          Enable weekend pricing
        </label>
        <fieldset className="md:col-span-2">
          <legend className="admin-field-label">Weekdays</legend>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day) => (
              <label key={day.id} className="text-sm flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={form.weekdays.includes(day.id)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      weekdays: e.target.checked ? [...form.weekdays, day.id] : form.weekdays.filter((id) => id !== day.id),
                    })
                  }
                />
                {day.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="admin-field-label">Adjustment type
          <select className="admin-input" value={form.adjustmentType} onChange={(e) => setForm({ ...form, adjustmentType: e.target.value })}>
            <option value="percent">Percentage adjustment</option>
            <option value="fixed_amount">Fixed amount adjustment</option>
            <option value="fixed_nightly">Fixed nightly rate</option>
          </select>
        </label>
        <label className="admin-field-label">Direction
          <select className="admin-input" value={form.adjustmentDirection} onChange={(e) => setForm({ ...form, adjustmentDirection: e.target.value })}>
            <option value="increase">Increase</option>
            <option value="decrease">Decrease</option>
          </select>
        </label>
        {form.adjustmentType === "percent" ? (
          <label className="admin-field-label">Weekend percent<input className="admin-input" value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} /></label>
        ) : (
          <label className="admin-field-label">Amount<input className="admin-input" value={form.amountMajor} onChange={(e) => setForm({ ...form, amountMajor: e.target.value })} /></label>
        )}
        <label className="admin-field-label">Stacking policy
          <select className="admin-input" value={form.stackingPolicy} onChange={(e) => setForm({ ...form, stackingPolicy: e.target.value })}>
            <option value="after_season">Apply after seasonal rate</option>
            <option value="skip_when_season">Skip when a seasonal rate applies</option>
            <option value="skip_when_override">Skip when a daily override applies</option>
          </select>
        </label>
        <label className="admin-field-label">Status
          <select className="admin-input" value={form.lifecycleStatus} onChange={(e) => setForm({ ...form, lifecycleStatus: e.target.value })}>
            <option value="draft">Draft</option>
            <option value="active">Active configuration</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <AdminButton loading={busy} onClick={() => void save()}>Save weekend pricing</AdminButton>
      </article>
    </div>
  );
}
