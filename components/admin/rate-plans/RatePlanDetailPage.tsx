"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";
import { fetchRatePlan, ratePlanAction } from "@/lib/admin/rate-plan-client";
import { formatMinorMoney } from "@/lib/admin/format";

export function RatePlanDetailPage({ planId }: { planId: string }) {
  const router = useRouter();
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    try {
      setDetail(await fetchRatePlan(planId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load rate plan.");
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const data = await fetchRatePlan(planId);
        if (active) setDetail(data);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load rate plan.");
      }
    })();
    return () => {
      active = false;
    };
  }, [planId]);

  if (error && !detail) return <AdminErrorState title="Failed to load rate plan" message={error} onRetry={load} />;
  if (!detail) return <AdminLoadingSkeleton variant="table" rows={6} />;

  const plan = detail.plan as Record<string, unknown>;
  const parent = detail.parent as Record<string, unknown> | null;
  const children = (detail.children as Array<Record<string, unknown>>) || [];
  const history = (detail.history as Array<Record<string, unknown>>) || [];

  const run = async (action: string) => {
    setBusy(action);
    setError(null);
    try {
      if (action === "duplicate") {
        const result = await ratePlanAction(planId, "duplicate");
        router.push(`/admin/rates/plans/${result.plan.id}/edit`);
        return;
      }
      await ratePlanAction(planId, action, Number(plan.version));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Rates & Availability"
        title={String(plan.publicName || "Rate plan")}
        subtitle={`${plan.code} · configuration only, not publicly bookable`}
        backHref="/admin/rates/plans"
        backLabel="Back to rate plans"
        actions={
          <>
            <Link href={`/admin/rates/plans/${planId}/edit`} className="admin-primary-button">Edit rate plan</Link>
            <Link href={`/admin/rates/preview?planId=${planId}`} className="admin-secondary-button">Preview price</Link>
          </>
        }
      />
      <div className="rate-plan-notice">
        Active configuration does not enable public sales. Derived child plans recalculate from the current parent.
      </div>
      {error ? <p className="text-sm" style={{ color: "var(--ops-danger)" }} data-testid="rate-plan-action-error">{error}</p> : null}

      <article className="admin-ops-card p-4 md:p-5 space-y-2">
        <AdminStatusBadge status={String(plan.lifecycleStatus)} label={String(plan.lifecycleLabel)} />
        <p>{String(plan.publicDescription || "No public description.")}</p>
        <p className="text-sm"><strong>Internal notes:</strong> {String(plan.internalNotes || "—")}</p>
        <p className="text-sm"><strong>Pricing method:</strong> {String(plan.pricingModeLabel)}</p>
        <p className="text-sm"><strong>Parent:</strong> {parent ? String(parent.publicName) : "None"}</p>
        <p className="text-sm"><strong>Meal inclusions:</strong> {String((plan.mealPlan as { label?: string })?.label || "")}</p>
        <p className="text-sm"><strong>Cancellation:</strong> {String((plan.cancellationPolicy as { type?: string })?.type || "")}</p>
        <p className="text-sm"><strong>Payment:</strong> {String((plan.paymentPolicy as { prepayment?: string })?.prepayment || "")}</p>
        <p className="text-sm"><strong>Last updated:</strong> {String(plan.updatedAt)}</p>
        {plan.adjustmentAmountMinor != null ? (
          <p className="text-sm">Fixed adjustment {formatMinorMoney(Number(plan.adjustmentAmountMinor), String(plan.currency))}</p>
        ) : null}
      </article>

      <article className="admin-ops-card p-4 md:p-5" data-testid="rate-dependencies">
        <h2 className="font-semibold mb-2">Rate dependencies</h2>
        <p className="text-sm">Parent: {parent ? String(parent.publicName) : "This plan is a root rate."}</p>
        <ul className="list-disc pl-5 text-sm mt-2">
          {children.length ? children.map((child) => <li key={String(child.id)}>{String(child.publicName)}</li>) : <li>No derived child plans.</li>}
        </ul>
        {children.length ? (
          <p className="text-sm mt-2">Changing or archiving this parent affects {children.map((child) => String(child.publicName)).join(", ")}.</p>
        ) : null}
      </article>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="admin-secondary-button" disabled={Boolean(busy)} onClick={() => void run("duplicate")}>Duplicate</button>
        <button type="button" className="admin-secondary-button" disabled={Boolean(busy)} onClick={() => void run("activate")}>Activate configuration</button>
        <button type="button" className="admin-secondary-button" disabled={Boolean(busy)} onClick={() => void run("deactivate")}>Deactivate</button>
        <button type="button" className="admin-secondary-button" disabled={Boolean(busy)} onClick={() => void run("archive")}>Archive</button>
        <button type="button" className="admin-secondary-button" disabled={Boolean(busy)} onClick={() => void run("restore")}>Restore</button>
      </div>

      <article className="admin-ops-card p-4 md:p-5">
        <h2 className="font-semibold mb-2">Administrative history</h2>
        <ul className="text-sm space-y-1">
          {history.map((event) => (
            <li key={String(event.id)}>{String(event.createdAt)} · {String(event.summary)}</li>
          ))}
        </ul>
      </article>
    </div>
  );
}
