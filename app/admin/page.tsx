"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminMetricCard } from "@/components/admin/ui/AdminMetricCard";
import { AdminCard } from "@/components/admin/ui/AdminCard";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminEmptyState } from "@/components/admin/ui/AdminEmptyState";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";
import type { DashboardSummary } from "@/lib/services/dashboard-summary";
import { formatMoney, formatPropertyDate, reservationReference, reservationReferenceLabel } from "@/lib/admin/format";
import {
  BedDouble,
  CalendarCheck,
  Clock,
  Eye,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  Users,
} from "lucide-react";

type OpsTab = "arrivals" | "departures" | "pending";

export default function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<OpsTab>("arrivals");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch("/api/admin/dashboard/summary", { cache: "no-store" });
      if (!response.ok) throw new Error("Failed to load dashboard summary");
      const data = (await response.json()) as DashboardSummary;
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        if (!active) return;
        setLoading(true);
        setError(null);
        const response = await fetch("/api/admin/dashboard/summary", { cache: "no-store" });
        if (!response.ok) throw new Error("Failed to load dashboard summary");
        const data = (await response.json()) as DashboardSummary;
        if (!active) return;
        setSummary(data);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load dashboard");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          kicker="Operations"
          title="Dashboard"
          subtitle="An overview of today's property activity."
        />
        <AdminLoadingSkeleton variant="metrics" />
        <AdminLoadingSkeleton variant="table" rows={5} />
      </div>
    );
  }

  if (error || !summary) {
    return <AdminErrorState title="Dashboard unavailable" message={error || "Unknown error"} onRetry={load} />;
  }

  const { metrics, operations, recentReservations, actionRequired, analytics, propertyDate } = summary;
  const tabRows =
  tab === "arrivals" ? operations.arrivals :
    tab === "departures" ? operations.departures :
    operations.pending;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Operations"
        title="Dashboard"
        subtitle="An overview of today's property activity."
        meta={
          <span className="admin-ops-property-date inline-flex">
            Property date: {formatPropertyDate(propertyDate, { month: "long", day: "numeric", year: "numeric" })}
          </span>
        }
        actions={
          <DashboardQuickActions />
        }
      />

      <section className="admin-dashboard-metrics">
        <AdminMetricCard label="Total reservations" value={metrics.totalReservations} hint="All statuses" icon={CalendarCheck} />
        <AdminMetricCard label="Pending requests" value={metrics.pendingRequests} hint="Awaiting review" icon={Clock} />
        <AdminMetricCard label="Confirmed reservations" value={metrics.confirmedReservations} hint="Confirmed stays" icon={Users} />
        <AdminMetricCard label="Today's arrivals" value={metrics.todaysArrivals} hint="Confirmed check-ins today" icon={PlaneLanding} />
        <AdminMetricCard label="Today's departures" value={metrics.todaysDepartures} hint="Confirmed check-outs today" icon={PlaneTakeoff} />
        <AdminMetricCard label="Active room listings" value={metrics.activeRoomListings} hint="Published room types" icon={BedDouble} />
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-[1.1fr_0.9fr] gap-5">
        <AdminCard>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <SectionHeading title="Today's operations" description="Confirmed arrivals and departures plus pending requests." />
            <div className="admin-ops-tabs">
              <button type="button" className={`admin-ops-tab ${tab === "arrivals" ? "is-active" : ""}`} onClick={() => setTab("arrivals")}>
                Arrivals
              </button>
              <button type="button" className={`admin-ops-tab ${tab === "departures" ? "is-active" : ""}`} onClick={() => setTab("departures")}>
                Departures
              </button>
              <button type="button" className={`admin-ops-tab ${tab === "pending" ? "is-active" : ""}`} onClick={() => setTab("pending")}>
                Pending requests
              </button>
            </div>
          </div>

          {tabRows.length === 0 ? (
            <AdminEmptyState icon={CalendarCheck} title="No records for this view" />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="admin-ops-table">
                  <thead>
                    <tr>
                      <th>Guest</th>
                      <th>Reference</th>
                      <th>Room</th>
                      <th>Stay</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {tabRows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.guestName}</td>
                        <td className="font-mono text-xs" title={reservationReference(row)}>
                          {reservationReferenceLabel(row)}
                        </td>
                        <td>{row.roomName}</td>
                        <td>
                          {formatPropertyDate(row.checkIn)} – {formatPropertyDate(row.checkOut)}
                        </td>
                        <td>
                          <AdminStatusBadge status={row.status} dot />
                        </td>
                        <td className="text-right">
                          <Link href={`/admin/bookings/${row.id}`} className="text-sm font-semibold" style={{ color: "var(--ops-primary)" }}>
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden space-y-3">
                {tabRows.map((row) => (
                  <DashboardReservationCard key={row.id} row={row} />
                ))}
              </div>
            </>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/admin/bookings?view=arrivals_today" className="admin-btn admin-btn-secondary">
              Arrivals list
            </Link>
            <Link href="/admin/bookings?view=departures_today" className="admin-btn admin-btn-secondary">
              Departures list
            </Link>
            <Link href="/admin/bookings?status=pending" className="admin-btn admin-btn-secondary">
              Pending requests
            </Link>
          </div>
        </AdminCard>

        <div className="space-y-5">
          <AdminCard>
            <SectionHeading title="Action required" description="Live operational items from reservation data." />
            <ul className="space-y-3 text-sm" style={{ color: "var(--ops-text)" }}>
              <li className="flex items-center justify-between gap-3">
                <span>Pending reservations to review</span>
                <strong>{actionRequired.pendingReview}</strong>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span>Confirmed arrivals (next 7 days)</span>
                <strong>{actionRequired.confirmedArrivalsNext7Days}</strong>
              </li>
            </ul>
          </AdminCard>

          <AdminCard>
            <SectionHeading title="Website analytics" description="Public site traffic, separate from reservations." />
            <div className="flex items-center gap-3">
              <div className="admin-metric-card-icon">
                <Eye className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs" style={{ color: "var(--ops-muted)" }}>
                  Page views · {analytics.viewsDate}
                </p>
                <p className="text-2xl font-bold">{analytics.viewsToday}</p>
              </div>
            </div>
          </AdminCard>
        </div>
      </section>

      <AdminCard padding="none" className="overflow-hidden">
        <div className="p-5 md:p-6 flex items-center justify-between gap-3 border-b" style={{ borderColor: "var(--ops-border)" }}>
          <SectionHeading title="Recent reservations" description="Latest booking records by created date." />
          <Link href="/admin/bookings" className="admin-btn admin-btn-secondary">
            View all reservations
          </Link>
        </div>
        {recentReservations.length === 0 ? (
          <AdminEmptyState icon={CalendarCheck} title="No reservations yet" />
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="admin-ops-table admin-reservations-table">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Guest</th>
                    <th>Room</th>
                    <th>Check-in</th>
                    <th>Check-out</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th className="admin-ops-table-sticky-actions" />
                  </tr>
                </thead>
                <tbody>
                  {recentReservations.map((row) => (
                    <tr key={row.id}>
                      <td className="font-mono text-xs" title={reservationReference(row)}>
                        {reservationReferenceLabel(row)}
                      </td>
                      <td>{row.guestName}</td>
                      <td>{row.roomName}</td>
                      <td>{formatPropertyDate(row.checkIn, { month: "short", day: "numeric" })}</td>
                      <td>{formatPropertyDate(row.checkOut, { month: "short", day: "numeric" })}</td>
                      <td>{formatMoney(row.total, row.currency || "USD")}</td>
                      <td>
                        <AdminStatusBadge status={row.status} dot />
                      </td>
                      <td className="text-right admin-ops-table-sticky-actions">
                        <Link href={`/admin/bookings/${row.id}`} className="text-sm font-semibold" style={{ color: "var(--ops-primary)" }}>
                          Details
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="lg:hidden p-4 space-y-3">
              {recentReservations.map((row) => (
                <DashboardReservationCard key={row.id} row={row} showAmount />
              ))}
            </div>
          </>
        )}
      </AdminCard>
    </div>
  );
}

function DashboardQuickActions() {
  return (
    <div className="admin-dashboard-quick-actions">
      <Link href="/admin/rooms/new" className="admin-primary-button">
        <Plus className="h-4 w-4" /> Add room
      </Link>
      <Link href="/admin/bookings?status=pending" className="admin-secondary-button">
        Review pending
      </Link>
    </div>
  );
}

function DashboardReservationCard({
  row,
  showAmount,
}: {
  row: DashboardSummary["recentReservations"][number];
  showAmount?: boolean;
}) {
  const ref = reservationReference(row);
  return (
    <article className="admin-booking-mobile-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{row.guestName}</p>
          <p className="text-xs font-mono mt-0.5" title={ref}>
            {reservationReferenceLabel(row)}
          </p>
        </div>
        <AdminStatusBadge status={row.status} dot />
      </div>
      <div className="admin-booking-mobile-meta">
        <span>{row.roomName}</span>
        <span>
          {formatPropertyDate(row.checkIn)} – {formatPropertyDate(row.checkOut)}
        </span>
        {showAmount ? <span>{formatMoney(row.total, row.currency || "USD")}</span> : null}
      </div>
      <Link href={`/admin/bookings/${row.id}`} className="admin-secondary-button w-full justify-center mt-2">
        View reservation
      </Link>
    </article>
  );
}

function SectionHeading({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h2 className="text-base font-semibold" style={{ color: "var(--ops-text)" }}>
        {title}
      </h2>
      <p className="text-sm mt-0.5" style={{ color: "var(--ops-muted)" }}>
        {description}
      </p>
    </div>
  );
}