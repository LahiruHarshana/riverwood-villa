"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Sun } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminButton } from "@/components/admin/ui/AdminButton";
import { AdminEmptyState } from "@/components/admin/ui/AdminEmptyState";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminSearchInput } from "@/components/admin/ui/AdminSearchInput";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";
import { fetchSeasonalRates, saveSeasonalRate } from "@/lib/admin/dynamic-pricing-client";
import { fetchRatePlanCatalog } from "@/lib/admin/rate-plan-client";
import { formatMinorMoney } from "@/lib/admin/format";

type SeasonRow = {
  id: string;
  name: string;
  code: string;
  startDate: string;
  endDate: string;
  priority: number;
  lifecycleStatus: string;
  lifecycleLabel: string;
  adjustmentType: string;
  amountMinor: number | null;
  percent: number | null;
  currency: string;
  version: number;
};

export function SeasonalRatesPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seasons, setSeasons] = useState<SeasonRow[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [rooms, setRooms] = useState<Array<{ id: string; name: string }>>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, catalog] = await Promise.all([
        fetchSeasonalRates({ search, lifecycleStatus: status }),
        fetchRatePlanCatalog(),
      ]);
      setSeasons(list.seasons || []);
      setRooms(catalog.rooms || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load seasonal rates.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [list, catalog] = await Promise.all([
          fetchSeasonalRates({ search, lifecycleStatus: status }),
          fetchRatePlanCatalog(),
        ]);
        if (!active) return;
        setSeasons(list.seasons || []);
        setRooms(catalog.rooms || []);
        setError(null);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load seasonal rates.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [search, status]);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Rates & Availability"
        title="Seasonal Rates"
        subtitle="Configure date-range rates. Public booking still uses the legacy nightly price."
        actions={
          <Link href="/admin/rates/seasons/new" className="admin-btn admin-btn-primary">
            Create season
          </Link>
        }
      />
      <div className="rate-plan-notice">Seasonal rates are admin configuration only. They do not change public checkout.</div>
      <div className="flex flex-wrap gap-3">
        <AdminSearchInput value={search} onChange={setSearch} placeholder="Search seasons" />
        <select className="admin-input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
          <option value="all">All statuses</option>
          <option value="draft">Draft</option>
          <option value="active">Active configuration</option>
          <option value="inactive">Inactive</option>
          <option value="archived">Archived</option>
        </select>
      </div>
      {loading ? <AdminLoadingSkeleton /> : null}
      {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}
      {!loading && !error && !seasons.length ? (
        <AdminEmptyState icon={Sun} title="No seasonal rates" description="Create a draft season to begin. Do not invent live property dates." />
      ) : null}
      {!loading && seasons.length ? (
        <div className="rate-plan-table-wrap keep-on-mobile admin-ops-card" data-testid="seasonal-rate-list">
          <table className="rate-plan-table">
            <thead>
              <tr>
                <th>Season</th>
                <th>Dates</th>
                <th>Adjustment</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {seasons.map((season) => (
                <tr key={season.id}>
                  <td>
                    <Link href={`/admin/rates/seasons/${season.id}`}>{season.name}</Link>
                    <div className="text-xs" style={{ color: "var(--ops-muted)" }}>{season.code}</div>
                  </td>
                  <td>{season.startDate} → {season.endDate}</td>
                  <td>
                    {season.adjustmentType === "percent"
                      ? `${season.percent}%`
                      : formatMinorMoney(season.amountMinor, season.currency)}
                  </td>
                  <td>{season.priority}</td>
                  <td><AdminStatusBadge status={season.lifecycleStatus} label={season.lifecycleLabel} /></td>
                  <td className="flex flex-wrap gap-2">
                    <Link href={`/admin/rates/seasons/${season.id}`} className="admin-secondary-button">Edit</Link>
                    {season.lifecycleStatus !== "archived" ? (
                      <AdminButton
                        variant="secondary"
                        onClick={() =>
                          void saveSeasonalRate({ lifecycleStatus: "archived", version: season.version }, season.id).then(load)
                        }
                      >
                        Archive
                      </AdminButton>
                    ) : (
                      <AdminButton
                        variant="secondary"
                        onClick={() =>
                          void saveSeasonalRate({ lifecycleStatus: "draft", version: season.version }, season.id).then(load)
                        }
                      >
                        Restore
                      </AdminButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {rooms.length ? <p className="text-xs" style={{ color: "var(--ops-muted)" }}>{rooms.length} room type(s) available for season assignment.</p> : null}
    </div>
  );
}
