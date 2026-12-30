"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookingStatusBadge } from "@/components/admin/BookingStatusBadge";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { FilterChips } from "@/components/admin/FilterChips";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminSearchInput } from "@/components/admin/ui/AdminSearchInput";
import { deleteBooking, type Booking } from "@/lib/firestore/bookings";
import { filtersToSearchParams, parseReservationListFilters } from "@/lib/admin/booking-filters";
import { fetchReservations } from "@/lib/admin/reservation-client";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { AdminEmptyState } from "@/components/admin/ui/AdminEmptyState";

type ReservationRow = Booking & {
  source?: string | null;
  paymentStatusLabel?: string;
  outstandingBalanceLabel?: string;
  reference?: string;
};

export function ReservationsListPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const listFilters = useMemo(() => parseReservationListFilters(searchParams), [searchParams]);
  const [rows, setRows] = useState<ReservationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const query = useMemo(
    () => ({
      status: listFilters.status,
      view: listFilters.view,
      q: listFilters.q,
      roomId: listFilters.roomId,
      source: listFilters.source,
      arrivalFrom: listFilters.arrivalFrom,
      arrivalTo: listFilters.arrivalTo,
      departureFrom: listFilters.departureFrom,
      departureTo: listFilters.departureTo,
      sort: listFilters.sort || "createdAt",
      order: listFilters.order || "desc",
      page: listFilters.page || "1",
      pageSize: listFilters.pageSize || "20",
    }),
    [listFilters]
  );

  const mapRows = (reservations: Array<Record<string, unknown>>): ReservationRow[] =>
    reservations.map((row) => ({
      ...row,
      id: String(row.id || ""),
      checkIn: row.checkIn ? new Date(String(row.checkIn)) : new Date(0),
      checkOut: row.checkOut ? new Date(String(row.checkOut)) : new Date(0),
      createdAt: row.createdAt ? new Date(String(row.createdAt)) : new Date(0),
      guests: typeof row.guests === "number" ? row.guests : 1,
      specialRequests: String(row.specialRequests || ""),
      whatsappSent: Boolean(row.whatsappSent),
      roomId: String(row.roomId || ""),
      roomName: String(row.roomName || "Room"),
      guestName: String(row.guestName || ""),
      guestEmail: String(row.guestEmail || ""),
      guestPhone: String(row.guestPhone || ""),
      status: row.status as ReservationRow["status"],
    })) as ReservationRow[];

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await fetchReservations(query);
      const mapped = mapRows(data.reservations || []);
      setRows(mapped);
      setTotal(Number(data.total || mapped.length));
      setError(null);
    } catch (err) {
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await fetchReservations(query);
        if (!active) return;
        const mapped = mapRows(data.reservations || []);
        setRows(mapped);
        setTotal(Number(data.total || mapped.length));
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err as Error);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [query]);

  const updateParams = useCallback(
    (next: Record<string, string | undefined>) => {
      const merged = { ...listFilters, ...next };
      if (merged.status === "all") delete merged.status;
      const params = filtersToSearchParams(merged);
      const queryString = params.toString();
      router.push(queryString ? `${pathname}?${queryString}` : pathname);
    },
    [listFilters, pathname, router]
  );

  const statusFilter = listFilters.status || "all";
  const page = Number(listFilters.page || 1);
  const pageSize = Number(listFilters.pageSize || 20);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const handleDelete = async (id: string) => {
    try {
      await deleteBooking(id);
      await load();
    } catch (deleteError) {
      console.error("Failed to delete booking:", deleteError);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <AdminPageHeader kicker="Reservations" title="Reservations" subtitle="Manage booking requests and guest stays." />
        <AdminLoadingSkeleton variant="table" rows={8} />
      </div>
    );
  }

  if (error) {
    return <AdminErrorState title="Failed to load reservations" message={error.message} onRetry={load} />;
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Reservations"
        title="Reservations"
        subtitle="Search, filter and operate existing guest reservations."
        actions={
          <Link href="/admin/reservations/new" className="admin-btn admin-btn-primary">
            New reservation
          </Link>
        }
      />

      <div className="admin-summary-strip">
        <SummaryStat label="Results" value={total} />
        <SummaryStat label="This page" value={rows.length} />
      </div>

      <article className="admin-ops-card p-4 md:p-5 space-y-4">
        <FilterChips
          value={statusFilter}
          onChange={(value) => updateParams({ status: value === "all" ? undefined : value, view: undefined, page: "1" })}
          ariaLabel="Reservation status filters"
          options={[
            { value: "all", label: "All" },
            { value: "pending", label: "Pending" },
            { value: "confirmed", label: "Confirmed" },
            { value: "checked_in", label: "Checked in" },
            { value: "checked_out", label: "Checked out" },
            { value: "cancelled", label: "Cancelled" },
            { value: "declined", label: "Declined" },
            { value: "no_show", label: "No-show" },
          ]}
        />

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <AdminSearchInput
            className="admin-reservation-search"
            value={listFilters.q || ""}
            onChange={(value) => updateParams({ q: value || undefined, page: "1" })}
            placeholder="Search reservations"
            ariaLabel="Search guest, reference, email, or phone"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`admin-ops-tab ${listFilters.view === "arrivals_today" ? "is-active" : ""}`}
              onClick={() =>
                updateParams({
                  view: listFilters.view === "arrivals_today" ? undefined : "arrivals_today",
                  page: "1",
                })
              }
            >
              Arrivals today
            </button>
            <button
              type="button"
              className={`admin-ops-tab ${listFilters.view === "departures_today" ? "is-active" : ""}`}
              onClick={() =>
                updateParams({
                  view: listFilters.view === "departures_today" ? undefined : "departures_today",
                  page: "1",
                })
              }
            >
              Departures today
            </button>
            <button
              type="button"
              className={`admin-ops-tab ${listFilters.view === "upcoming_arrivals" ? "is-active" : ""}`}
              onClick={() =>
                updateParams({
                  view: listFilters.view === "upcoming_arrivals" ? undefined : "upcoming_arrivals",
                  page: "1",
                })
              }
            >
              Upcoming arrivals
            </button>
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => router.push(pathname)}>
              Clear filters
            </button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="admin-field-label">
            Source
            <select
              className="admin-input"
              value={listFilters.source || ""}
              onChange={(event) => updateParams({ source: event.target.value || undefined, page: "1" })}
            >
              <option value="">All sources</option>
              <option value="website">Website</option>
              <option value="booking_com">Booking.com</option>
              <option value="airbnb">Airbnb</option>
              <option value="agoda">Agoda</option>
              <option value="expedia">Expedia</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="telephone">Telephone</option>
              <option value="walk_in">Walk-in</option>
              <option value="travel_agent">Travel agent</option>
              <option value="other">Other</option>
              <option value="not_recorded">Not recorded</option>
            </select>
          </label>
          <label className="admin-field-label">
            Arrival from
            <input
              className="admin-input"
              type="date"
              value={listFilters.arrivalFrom || ""}
              onChange={(event) => updateParams({ arrivalFrom: event.target.value || undefined, page: "1" })}
            />
          </label>
          <label className="admin-field-label">
            Arrival to
            <input
              className="admin-input"
              type="date"
              value={listFilters.arrivalTo || ""}
              onChange={(event) => updateParams({ arrivalTo: event.target.value || undefined, page: "1" })}
            />
          </label>
          <label className="admin-field-label">
            Departure from
            <input
              className="admin-input"
              type="date"
              value={listFilters.departureFrom || ""}
              onChange={(event) => updateParams({ departureFrom: event.target.value || undefined, page: "1" })}
            />
          </label>
          <label className="admin-field-label">
            Departure to
            <input
              className="admin-input"
              type="date"
              value={listFilters.departureTo || ""}
              onChange={(event) => updateParams({ departureTo: event.target.value || undefined, page: "1" })}
            />
          </label>
          <label className="admin-field-label">
            Sort by
            <select
              className="admin-input"
              value={`${listFilters.sort || "createdAt"}:${listFilters.order || "desc"}`}
              onChange={(event) => {
                const [sort, order] = event.target.value.split(":");
                updateParams({ sort, order, page: "1" });
              }}
            >
              <option value="createdAt:desc">Newest created</option>
              <option value="checkIn:asc">Arrival date</option>
              <option value="checkOut:asc">Departure date</option>
              <option value="guestName:asc">Guest name</option>
              <option value="status:asc">Status</option>
              <option value="total:desc">Total</option>
            </select>
          </label>
        </div>

        <p className="text-xs" style={{ color: "var(--ops-muted)" }}>
          Showing {rows.length} of {total} reservation{total === 1 ? "" : "s"}
        </p>
      </article>

      {rows.length === 0 ? (
        <AdminEmptyState
          icon={CalendarDays}
          title={listFilters.q || listFilters.view ? "No reservations match these filters" : "No reservations yet"}
          description="Reservation requests will appear here when guests submit booking enquiries."
        />
      ) : (
        <div className="admin-ops-card p-3 sm:p-4 space-y-3">
          <div className="hidden overflow-x-auto xl:block" data-testid="reservation-desktop-table">
            <table className="w-full text-left text-sm admin-table admin-table-zebra admin-reservation-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Status</th>
                  <th>Guest</th>
                  <th>Stay</th>
                  <th>Source</th>
                  <th>Payment</th>
                  <th>Balance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() =>
                      router.push(
                        `${pathname.startsWith("/admin/reservations") ? "/admin/reservations" : "/admin/bookings"}/${row.id}`
                      )
                    }
                  >
                    <td className="font-mono text-xs">{row.bookingReference || row.reference || row.id}</td>
                    <td>
                      <BookingStatusBadge status={row.status} />
                    </td>
                    <td>
                      <div className="font-medium">{row.guestName || "Not recorded"}</div>
                      <div className="text-xs" style={{ color: "var(--ops-muted)" }}>
                        {row.guestEmail || "Contact not recorded"}
                      </div>
                    </td>
                    <td>
                      {row.roomName}
                      <div className="text-xs whitespace-nowrap" style={{ color: "var(--ops-muted)" }}>
                        {row.checkIn.toISOString().slice(0, 10)} → {row.checkOut.toISOString().slice(0, 10)}
                      </div>
                    </td>
                    <td>{row.source || "Not recorded"}</td>
                    <td>{row.paymentStatusLabel || "Not recorded"}</td>
                    <td>{row.outstandingBalanceLabel || "Not recorded"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 xl:hidden" data-testid="reservation-responsive-cards">
            {rows.map((row) => {
              const detailPath = `${pathname.startsWith("/admin/reservations") ? "/admin/reservations" : "/admin/bookings"}/${row.id}`;
              return (
                <article key={row.id} className="admin-booking-mobile-card">
                  <button type="button" className="w-full text-left" onClick={() => router.push(detailPath)}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-black" style={{ color: "var(--ra-ink-strong)" }}>
                          {row.guestName || "Not recorded"}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold" style={{ color: "var(--ra-ink-muted)" }}>
                          {row.roomName}
                        </p>
                      </div>
                      <BookingStatusBadge status={row.status} dot />
                    </div>
                    <dl className="admin-reservation-card-meta">
                      <div>
                        <dt>Reference</dt>
                        <dd className="font-mono">{row.bookingReference || row.reference || row.id}</dd>
                      </div>
                      <div>
                        <dt>Stay</dt>
                        <dd>
                          {row.checkIn.toISOString().slice(0, 10)} → {row.checkOut.toISOString().slice(0, 10)}
                        </dd>
                      </div>
                      <div>
                        <dt>Payment</dt>
                        <dd data-testid={`reservation-payment-${row.id}`}>{row.paymentStatusLabel || "Not recorded"}</dd>
                      </div>
                      <div>
                        <dt>Balance</dt>
                        <dd data-testid={`reservation-balance-${row.id}`}>{row.outstandingBalanceLabel || "Not recorded"}</dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-xs font-bold" style={{ color: "var(--ops-primary)" }}>
                      View details →
                    </p>
                  </button>
                  {row.status === "cancelled" ? (
                    <button
                      type="button"
                      className="admin-booking-mobile-delete"
                      onClick={() => void handleDelete(row.id)}
                    >
                      Remove cancelled booking
                    </button>
                  ) : null}
                </article>
              );
            })}
          </div>
          <div className="flex items-center justify-between px-1 py-2">
            <p className="text-sm" style={{ color: "var(--ops-muted)" }}>
              Page {page} of {pageCount}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                disabled={page <= 1}
                onClick={() => updateParams({ page: String(page - 1) })}
              >
                Previous
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                disabled={page >= pageCount}
                onClick={() => updateParams({ page: String(page + 1) })}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="admin-summary-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
