"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminButton } from "@/components/admin/ui/AdminButton";
import { AdminEmptyState } from "@/components/admin/ui/AdminEmptyState";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";
import { fetchOccupancyRules, saveOccupancyRule } from "@/lib/admin/dynamic-pricing-client";
import { fetchRatePlanCatalog } from "@/lib/admin/rate-plan-client";
import { formatMinorMoney } from "@/lib/admin/format";

export function OccupancyPricingPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rooms, setRooms] = useState<Array<{ id: string; name: string }>>([]);
  const [rules, setRules] = useState<Array<Record<string, unknown>>>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [form, setForm] = useState({
    name: "Standard occupancy",
    roomTypeId: "",
    includedGuests: "2",
    extraAdultAmountMajor: "10",
    extraChildAmountMajor: "",
    extraInfantAmountMajor: "",
    childAgeMax: "",
    infantAgeMax: "",
    chargeBasis: "per_night",
    currency: "USD",
    lifecycleStatus: "active",
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalog, list] = await Promise.all([fetchRatePlanCatalog(), fetchOccupancyRules({ lifecycleStatus: "all" })]);
      setRooms(catalog.rooms || []);
      setRules(list.rules || []);
      const existing = (list.rules || [])[0];
      if (existing) {
        setEditingId(String(existing.id));
        setVersion(Number(existing.version));
      }
      setForm((current) => ({ ...current, roomTypeId: current.roomTypeId || catalog.rooms?.[0]?.id || "" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load occupancy rules.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [catalog, list] = await Promise.all([fetchRatePlanCatalog(), fetchOccupancyRules({ lifecycleStatus: "all" })]);
        if (!active) return;
        setRooms(catalog.rooms || []);
        setRules(list.rules || []);
        const existing = (list.rules || [])[0];
        if (existing) {
          setEditingId(String(existing.id));
          setVersion(Number(existing.version));
        }
        setForm((current) => ({ ...current, roomTypeId: current.roomTypeId || catalog.rooms?.[0]?.id || "" }));
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load occupancy rules.");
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
      await saveOccupancyRule({
        name: form.name,
        roomTypeId: form.roomTypeId,
        includedGuests: Number(form.includedGuests),
        extraAdultAmountMajor: Number(form.extraAdultAmountMajor),
        extraChildAmountMajor: form.extraChildAmountMajor ? Number(form.extraChildAmountMajor) : null,
        extraInfantAmountMajor: form.extraInfantAmountMajor ? Number(form.extraInfantAmountMajor) : null,
        childAgeMax: form.childAgeMax ? Number(form.childAgeMax) : null,
        infantAgeMax: form.infantAgeMax ? Number(form.infantAgeMax) : null,
        chargeBasis: form.chargeBasis,
        currency: form.currency,
        lifecycleStatus: form.lifecycleStatus,
        version,
      }, editingId || undefined);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save occupancy rule.");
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
        title="Occupancy Pricing"
        subtitle="Included guests and extra charges. Child and infant ages are required only when those charges are configured."
      />
      <div className="rate-plan-notice">Do not invent child age policies. Meal extras are not charged twice when meals are already included.</div>
      {error ? <p className="text-sm" style={{ color: "var(--ops-danger)" }}>{error}</p> : null}
      <article className="admin-ops-card p-4 md:p-5 grid gap-3 md:grid-cols-2" data-testid="occupancy-pricing-form">
        <label className="admin-field-label">Rule name<input className="admin-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="admin-field-label">Room type
          <select className="admin-input" value={form.roomTypeId} onChange={(e) => setForm({ ...form, roomTypeId: e.target.value })}>
            {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>
        <label className="admin-field-label">Included guests<input className="admin-input" value={form.includedGuests} onChange={(e) => setForm({ ...form, includedGuests: e.target.value })} /></label>
        <label className="admin-field-label">Additional adult charge<input className="admin-input" value={form.extraAdultAmountMajor} onChange={(e) => setForm({ ...form, extraAdultAmountMajor: e.target.value })} /></label>
        <label className="admin-field-label">Additional child charge<input className="admin-input" value={form.extraChildAmountMajor} onChange={(e) => setForm({ ...form, extraChildAmountMajor: e.target.value })} /></label>
        <label className="admin-field-label">Child age max<input className="admin-input" value={form.childAgeMax} onChange={(e) => setForm({ ...form, childAgeMax: e.target.value })} /></label>
        <label className="admin-field-label">Infant charge<input className="admin-input" value={form.extraInfantAmountMajor} onChange={(e) => setForm({ ...form, extraInfantAmountMajor: e.target.value })} /></label>
        <label className="admin-field-label">Infant age max<input className="admin-input" value={form.infantAgeMax} onChange={(e) => setForm({ ...form, infantAgeMax: e.target.value })} /></label>
        <label className="admin-field-label">Charge basis
          <select className="admin-input" value={form.chargeBasis} onChange={(e) => setForm({ ...form, chargeBasis: e.target.value })}>
            <option value="per_night">Per night</option>
            <option value="per_stay">Per stay</option>
          </select>
        </label>
        <AdminButton loading={busy} onClick={() => void save()}>Save occupancy rule</AdminButton>
      </article>
      {!rules.length ? (
        <AdminEmptyState icon={Users} title="No occupancy rules" description="Create a rule before extra-guest charges appear in preview." />
      ) : (
        <div className="rate-plan-table-wrap keep-on-mobile admin-ops-card" data-testid="occupancy-rule-list">
          <table className="rate-plan-table">
            <thead>
              <tr>
                <th>Rule</th>
                <th>Included</th>
                <th>Extra adult</th>
                <th>Basis</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={String(rule.id)}>
                  <td>{String(rule.name)}</td>
                  <td>{String(rule.includedGuests)}</td>
                  <td>{formatMinorMoney(Number(rule.extraAdultAmountMinor), String(rule.currency))}</td>
                  <td>{String(rule.chargeBasis)}</td>
                  <td><AdminStatusBadge status={String(rule.lifecycleStatus)} label={String(rule.lifecycleLabel)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
