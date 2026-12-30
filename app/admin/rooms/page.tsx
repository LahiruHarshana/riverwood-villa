"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRooms } from "@/hooks/useRooms";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { RoomTypesTable } from "@/components/admin/RoomTypesTable";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminEmptyState } from "@/components/admin/ui/AdminEmptyState";
import { AdminSearchInput } from "@/components/admin/ui/AdminSearchInput";
import { Plus, BedDouble } from "lucide-react";

export default function RoomsPage() {
  const { rooms, loading, error, refetch } = useRooms();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "unavailable">("all");

  const filteredRooms = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rooms.filter((room) => {
      const matchesQuery =
        !query ||
        room.name.toLowerCase().includes(query) ||
        room.slug.toLowerCase().includes(query);
      const published = room.isAvailable !== false;
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "published" && published) ||
        (statusFilter === "unavailable" && !published);
      return matchesQuery && matchesStatus;
    });
  }, [rooms, searchQuery, statusFilter]);

  if (loading) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          kicker="Inventory"
          title="Room Types"
          subtitle="Manage room information, facilities and availability."
        />
        <AdminLoadingSkeleton variant="table" rows={6} />
      </div>
    );
  }

  if (error) {
    return <AdminErrorState title="Failed to load room types" message={error.message} onRetry={refetch} />;
  }

  const publishedCount = rooms.filter((room) => room.isAvailable !== false).length;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Inventory"
        title="Room Types"
        subtitle="Manage room information, facilities and availability."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/rooms/ical" className="admin-secondary-button shrink-0">
              Calendar Sync (iCal)
            </Link>
            <Link href="/admin/rooms/new" className="admin-primary-button shrink-0">
              <Plus className="w-4 h-4" /> Add Room Type
            </Link>
          </div>
        }
      />

      <div className="admin-summary-strip">
        <SummaryStat label="Listings" value={rooms.length} />
        <SummaryStat label="Published" value={publishedCount} />
        <SummaryStat label="Unavailable" value={rooms.length - publishedCount} />
      </div>

      <article className="admin-ops-card p-4 md:p-5 space-y-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--ops-text)" }}>
          Search and filters
        </h2>
        <RoomStatusFilters status={statusFilter} onStatus={setStatusFilter} />
        <AdminSearchInput value={searchQuery} onChange={setSearchQuery} placeholder="Search room name or slug" />
        <p className="text-xs" style={{ color: "var(--ops-muted)" }}>
          Showing {filteredRooms.length} of {rooms.length} room type{rooms.length === 1 ? "" : "s"}
        </p>
      </article>

      {rooms.length === 0 ? (
        <div className="admin-empty-state-wrap">
          <AdminEmptyState
            icon={BedDouble}
            title="No room types yet"
            description="Create a room type to publish accommodation on the public website."
            action={
              <Link href="/admin/rooms/new" className="admin-primary-button">
                <Plus className="w-4 h-4" /> Add Room Type
              </Link>
            }
          />
        </div>
      ) : filteredRooms.length === 0 ? (
        <div className="admin-empty-state-wrap">
          <AdminEmptyState
            icon={BedDouble}
            title="No room types match these filters"
            description="Try clearing search or choose a different availability filter."
          />
        </div>
      ) : (
        <div className="admin-ops-card p-3 sm:p-4">
          <RoomTypesTable rooms={filteredRooms} />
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

function RoomStatusFilters({
  status,
  onStatus,
}: {
  status: "all" | "published" | "unavailable";
  onStatus: (value: "all" | "published" | "unavailable") => void;
}) {
  return (
    <div className="admin-ops-tabs">
      {[
        { id: "all", label: "All" },
        { id: "published", label: "Published" },
        { id: "unavailable", label: "Unavailable" },
      ].map((item) => (
        <button
          key={item.id}
          type="button"
          className={`admin-ops-tab ${status === item.id ? "is-active" : ""}`}
          onClick={() => onStatus(item.id as typeof status)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}