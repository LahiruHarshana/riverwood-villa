"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";

type Indicator = {
  id: string;
  label: string;
  state: string;
  detail: string;
  href?: string;
};

type ReadinessSummary = {
  readyCount: number;
  totalChecks: number;
  outstanding: number;
  criticalBlockers: number;
  verifiedAt: string;
};

export function InventoryReadinessPage() {
  const [indicators, setIndicators] = useState<Indicator[]>([]);
  const [summary, setSummary] = useState<ReadinessSummary | null>(null);
  const [productionActivationReady, setProductionActivationReady] = useState(false);
  const [loading, setLoading] = useState(true);

  const applyPayload = useCallback(
    (data: {
      indicators: Indicator[];
      productionActivationReady: boolean;
      summary?: ReadinessSummary;
    }) => {
      setIndicators(data.indicators);
      setProductionActivationReady(data.productionActivationReady);
      setSummary(
        data.summary ?? {
          readyCount: data.indicators.filter((i) => i.state === "ready").length,
          totalChecks: data.indicators.length,
          outstanding: data.indicators.filter((i) => i.state !== "ready").length,
          criticalBlockers: data.indicators.filter((i) => i.state === "conflict").length,
          verifiedAt: new Date().toISOString(),
        }
      );
    },
    []
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    const response = await fetch("/api/admin/inventory-readiness", { cache: "no-store" });
    if (response.ok) {
      applyPayload((await response.json()) as Parameters<typeof applyPayload>[0]);
    }
    setLoading(false);
  }, [applyPayload]);

  useEffect(() => {
    let active = true;
    (async () => {
      const response = await fetch("/api/admin/inventory-readiness", { cache: "no-store" });
      if (!active) return;
      if (response.ok) {
        applyPayload((await response.json()) as Parameters<typeof applyPayload>[0]);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [applyPayload]);

  if (loading) return <AdminLoadingSkeleton variant="metrics" />;

  const overall =
    summary && summary.criticalBlockers > 0
      ? "conflict"
      : summary && summary.outstanding === 0
        ? "ready"
        : "needs_review";

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Inventory"
        title="Inventory Readiness"
        subtitle="Operational readiness summary. This screen does not activate production inventory."
        actions={
          <button type="button" className="admin-secondary-button" onClick={() => void refresh()}>
            Refresh readiness
          </button>
        }
      />

      <div className="admin-summary-strip">
        <Metric label="Overall" value={overall.replace(/_/g, " ")} />
        <Metric label="Checks ready" value={`${summary?.readyCount ?? 0} / ${summary?.totalChecks ?? 0}`} />
        <Metric label="Outstanding" value={String(summary?.outstanding ?? 0)} />
        <Metric label="Critical blockers" value={String(summary?.criticalBlockers ?? 0)} />
        <Metric
          label="Production activation"
          value={productionActivationReady ? "Environment gates only" : "Not ready"}
        />
      </div>
      <p className="text-xs" style={{ color: "var(--ops-muted)" }}>
        Last verified: {summary?.verifiedAt ? new Date(summary.verifiedAt).toLocaleString() : "—"}
      </p>

      <ul className="space-y-3">
        {indicators.map((item) => (
          <li key={item.id} className="admin-ops-card p-4 flex flex-col sm:flex-row sm:justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <p className="font-semibold">{item.label}</p>
              <p className="text-sm" style={{ color: "var(--ops-muted)" }}>
                {item.detail}
              </p>
              {item.href ? (
                <Link href={item.href} className="room-wizard-link text-sm">
                  Open configuration
                </Link>
              ) : null}
            </div>
            <AdminStatusBadge status={item.state} label={item.state.replace(/_/g, " ")} dot />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="admin-ops-card p-3 min-w-[8rem]">
      <p className="text-xs uppercase tracking-wide" style={{ color: "var(--ops-muted)" }}>
        {label}
      </p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );
}