"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Plus, Tags } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminEmptyState } from "@/components/admin/ui/AdminEmptyState";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminMetricCard } from "@/components/admin/ui/AdminMetricCard";
import { AdminSearchInput } from "@/components/admin/ui/AdminSearchInput";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";
import { fetchRatePlanCatalog, fetchRatePlans, ratePlanAction } from "@/lib/admin/rate-plan-client";
import { formatMinorMoney } from "@/lib/admin/format";

type PlanRow = {
  id: string;
  publicName: string;
  code: string;
  lifecycleStatus: string;
  lifecycleLabel: string;
  pricingModeLabel: string;
  parentName: string | null;
  adjustmentPercent: number | null;
  adjustmentAmountMajor: number | null;
  adjustmentDirection: string | null;
  currency: string;
  mealPlan: { label: string };
  cancellationPolicy: { type: string };
  applicableRoomTypeIds: string[];
  appliesToEntireVilla: boolean;
  needsAttention: boolean;
  version: number;
};

function adjustmentText(plan: PlanRow) {
  if (!plan.adjustmentDirection) return "—";
  const dir = plan.adjustmentDirection === "decrease" ? "Decrease" : "Increase";
  if (plan.adjustmentPercent != null) return `${dir} ${plan.adjustmentPercent}%`;
  if (plan.adjustmentAmountMajor != null) return `${dir} ${formatMinorMoney(Math.round(plan.adjustmentAmountMajor * 100), plan.currency)}`;
  return dir;
}

export function RatePlansListPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, drafts: 0, inactive: 0, needsAttention: 0 });
  const [rooms, setRooms] = useState<Array<{ id: string; name: string }>>([]);
  const [search, setSearch] = useState("");
  const [roomTypeId, setRoomTypeId] = useState("");
  const [status, setStatus] = useState("all");
  const [currency, setCurrency] = useState("");
  const [pricingMode, setPricingMode] = useState("");
  const [mealPlan, setMealPlan] = useState("");
  const [cancellationType, setCancellationType] = useState("");
  const [entireVilla, setEntireVilla] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const query: Record<string, string> = {};
      if (search) query.search = search;
      if (roomTypeId) query.roomTypeId = roomTypeId;
      if (status) query.lifecycleStatus = status;
      if (currency) query.currency = currency;
      if (pricingMode) query.pricingMode = pricingMode;
      if (mealPlan) query.mealPlan = mealPlan;
      if (cancellationType) query.cancellationType = cancellationType;
      if (entireVilla) query.entireVilla = entireVilla;
      const [list, catalog] = await Promise.all([fetchRatePlans(query), fetchRatePlanCatalog()]);
      setPlans(list.plans);
      setSummary(list.summary);
      setRooms(catalog.rooms.map((room: { id: string; name: string }) => ({ id: room.id, name: room.name })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load rate plans.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const query: Record<string, string> = {};
        if (search) query.search = search;
        if (roomTypeId) query.roomTypeId = roomTypeId;
        if (status) query.lifecycleStatus = status;
        if (currency) query.currency = currency;
        if (pricingMode) query.pricingMode = pricingMode;
        if (mealPlan) query.mealPlan = mealPlan;
        if (cancellationType) query.cancellationType = cancellationType;
        if (entireVilla) query.entireVilla = entireVilla;
        const [list, catalog] = await Promise.all([fetchRatePlans(query), fetchRatePlanCatalog()]);
        if (!active) return;
        setPlans(list.plans);
        setSummary(list.summary);
        setRooms(catalog.rooms.map((room: { id: string; name: string }) => ({ id: room.id, name: room.name })));
        setError(null);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load rate plans.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [search, roomTypeId, status, currency, pricingMode, mealPlan, cancellationType, entireVilla]);

  const roomName = useMemo(() => {
    const map = new Map(rooms.map((room) => [room.id, room.name]));
    return (plan: PlanRow) => {
      const names = plan.applicableRoomTypeIds.map((id) => map.get(id) || id);
      if (plan.appliesToEntireVilla) names.push("Entire villa");
      return names.join(", ") || "Not assigned";
    };
  }, [rooms]);

  const runAction = async (plan: PlanRow, action: string) => {
    setBusyId(plan.id);
    try {
      if (action === "duplicate") {
        const result = await ratePlanAction(plan.id, "duplicate");
        router.push(`/admin/rates/plans/${result.plan.id}/edit`);
        return;
      }
      await ratePlanAction(plan.id, action, plan.version);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !plans.length) {
    return (
      <div className="space-y-6">
        <AdminPageHeader kicker="Rates & Availability" title="Rate Plans" subtitle="Manage prices, meals, cancellation conditions and booking rules for your accommodation." />
        <AdminLoadingSkeleton variant="table" rows={6} />
      </div>
    );
  }

  if (error && !plans.length) {
    return <AdminErrorState title="Failed to load rate plans" message={error} onRetry={load} />;
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Rates & Availability"
        title="Rate Plans"
        subtitle="Manage prices, meals, cancellation conditions and booking rules for your accommodation."
        actions={
          <>
            <Link href="/admin/rates/preview" className="admin-secondary-button">
              <Eye className="w-4 h-4" /> Preview Prices
            </Link>
            <Link href="/admin/rates/plans/new" className="admin-primary-button">
              <Plus className="w-4 h-4" /> Create Rate Plan
            </Link>
          </>
        }
      />

      <div className="rate-plan-notice" data-testid="rate-plan-config-notice">
        Configuration only. Active rate plans are stored for administration and preview. They are not selling on the public website.
      </div>

      {error ? <p className="text-sm" style={{ color: "var(--ops-danger)" }}>{error}</p> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <AdminMetricCard label="Total rate plans" value={summary.total} icon={Tags} />
        <AdminMetricCard label="Active configurations" value={summary.active} icon={Tags} />
        <AdminMetricCard label="Drafts" value={summary.drafts} icon={Tags} />
        <AdminMetricCard label="Inactive plans" value={summary.inactive} icon={Tags} />
        <AdminMetricCard label="Plans needing attention" value={summary.needsAttention} icon={Tags} />
      </div>

      <article className="admin-ops-card p-4 md:p-5 space-y-4">
        <AdminSearchInput value={search} onChange={setSearch} placeholder="Search by name or code" />
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-4">
          <select className="admin-input" value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)} aria-label="Room type">
            <option value="">All room types</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>{room.name}</option>
            ))}
          </select>
          <select className="admin-input" value={entireVilla} onChange={(e) => setEntireVilla(e.target.value)} aria-label="Entire villa">
            <option value="">Room types and villa</option>
            <option value="true">Entire villa only</option>
          </select>
          <select className="admin-input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Lifecycle status">
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="active">Active configuration</option>
            <option value="inactive">Inactive</option>
            <option value="archived">Archived</option>
          </select>
          <select className="admin-input" value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Currency">
            <option value="">All currencies</option>
            <option value="USD">USD</option>
            <option value="LKR">LKR</option>
          </select>
          <select className="admin-input" value={pricingMode} onChange={(e) => setPricingMode(e.target.value)} aria-label="Pricing mode">
            <option value="">All pricing modes</option>
            <option value="room_base">Room base price</option>
            <option value="independent">Independent price</option>
            <option value="derived_percent">Derived percentage</option>
            <option value="derived_fixed">Derived fixed amount</option>
          </select>
          <select className="admin-input" value={mealPlan} onChange={(e) => setMealPlan(e.target.value)} aria-label="Meal plan">
            <option value="">All meal plans</option>
            <option value="room_only">Room only</option>
            <option value="breakfast">Breakfast included</option>
            <option value="half_board">Half board</option>
            <option value="full_board">Full board</option>
          </select>
          <select className="admin-input" value={cancellationType} onChange={(e) => setCancellationType(e.target.value)} aria-label="Cancellation policy">
            <option value="">All cancellation policies</option>
            <option value="free">Free cancellation</option>
            <option value="non_refundable">Non-refundable</option>
            <option value="partially_refundable">Partially refundable</option>
            <option value="custom">Custom</option>
          </select>
        </div>
      </article>

      {!plans.length ? (
        <AdminEmptyState
          icon={Tags}
          title="No rate plans yet"
          description="Create a draft commercial offer. Templates do not invent prices or activate public sales."
          action={<Link href="/admin/rates/plans/new" className="admin-primary-button">Create Rate Plan</Link>}
        />
      ) : (
        <>
          <div className="rate-plan-table-wrap admin-ops-card">
            <table className="rate-plan-table">
              <thead>
                <tr>
                  <th>Rate plan name</th>
                  <th>Applicable accommodation</th>
                  <th>Pricing method</th>
                  <th>Parent plan</th>
                  <th>Adjustment</th>
                  <th>Meal inclusion</th>
                  <th>Cancellation</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((plan) => (
                  <tr key={plan.id}>
                    <td>
                      <Link href={`/admin/rates/plans/${plan.id}`} className="font-semibold">{plan.publicName || "Untitled draft"}</Link>
                      <div className="text-xs" style={{ color: "var(--ops-muted)" }}>{plan.code}</div>
                    </td>
                    <td>{roomName(plan)}</td>
                    <td>{plan.pricingModeLabel}</td>
                    <td>{plan.parentName || "—"}</td>
                    <td className={plan.adjustmentDirection === "decrease" ? "rate-adjust-decrease" : plan.adjustmentDirection === "increase" ? "rate-adjust-increase" : ""}>
                      {adjustmentText(plan)}
                    </td>
                    <td>{plan.mealPlan.label}</td>
                    <td>{plan.cancellationPolicy.type.replaceAll("_", " ")}</td>
                    <td><AdminStatusBadge status={plan.lifecycleStatus} label={plan.lifecycleLabel} /></td>
                    <td>
                      <details className="rate-plan-actions-menu">
                        <summary>Actions</summary>
                        <div className="rate-plan-actions">
                          <Link href={`/admin/rates/plans/${plan.id}`} className="admin-secondary-button">View details</Link>
                          <Link href={`/admin/rates/plans/${plan.id}/edit`} className="admin-secondary-button">Edit</Link>
                          <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "duplicate")}>Duplicate</button>
                          <Link href={`/admin/rates/preview?planId=${plan.id}`} className="admin-secondary-button">Preview price</Link>
                          {plan.lifecycleStatus === "draft" || plan.lifecycleStatus === "inactive" ? (
                            <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "activate")}>Activate configuration</button>
                          ) : null}
                          {plan.lifecycleStatus === "active" ? (
                            <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "deactivate")}>Deactivate</button>
                          ) : null}
                          {plan.lifecycleStatus !== "archived" ? (
                            <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "archive")}>Archive</button>
                          ) : (
                            <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "restore")}>Restore</button>
                          )}
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rate-plan-cards">
            {plans.map((plan) => (
              <article key={plan.id} className="rate-plan-card">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={`/admin/rates/plans/${plan.id}`} className="font-semibold">{plan.publicName || "Untitled draft"}</Link>
                    <p className="text-xs" style={{ color: "var(--ops-muted)" }}>{plan.code}</p>
                  </div>
                  <AdminStatusBadge status={plan.lifecycleStatus} label={plan.lifecycleLabel} />
                </div>
                <p className="text-sm mt-2">{roomName(plan)}</p>
                <p className="text-sm">{plan.pricingModeLabel} · {adjustmentText(plan)}</p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <Link href={`/admin/rates/plans/${plan.id}`} className="admin-secondary-button">View details</Link>
                  <Link href={`/admin/rates/plans/${plan.id}/edit`} className="admin-secondary-button">Edit</Link>
                  <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "duplicate")}>Duplicate</button>
                  <Link href={`/admin/rates/preview?planId=${plan.id}`} className="admin-secondary-button">Preview price</Link>
                  {plan.lifecycleStatus === "draft" || plan.lifecycleStatus === "inactive" ? (
                    <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "activate")}>Activate configuration</button>
                  ) : null}
                  {plan.lifecycleStatus === "active" ? (
                    <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "deactivate")}>Deactivate</button>
                  ) : null}
                  {plan.lifecycleStatus !== "archived" ? (
                    <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "archive")}>Archive</button>
                  ) : (
                    <button type="button" className="admin-secondary-button" disabled={busyId === plan.id} onClick={() => runAction(plan, "restore")}>Restore</button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
