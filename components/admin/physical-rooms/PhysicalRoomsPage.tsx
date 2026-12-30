"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Layers, AlertCircle } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminEmptyState } from "@/components/admin/ui/AdminEmptyState";
import { AdminSearchInput } from "@/components/admin/ui/AdminSearchInput";
import { useRooms } from "@/hooks/useRooms";
import type { RoomUnitListResponse, SerializedRoomUnit } from "@/components/admin/physical-rooms/types";

export function PhysicalRoomsPage() {
  const { rooms } = useRooms();
  const [data, setData] = useState<RoomUnitListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roomTypeId, setRoomTypeId] = useState("");
  const [status, setStatus] = useState<string>("");
  const [floor, setFloor] = useState("");
  const [villa, setVilla] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (roomTypeId) params.set("roomTypeId", roomTypeId);
      if (status) params.set("operationalStatus", status);
      if (search.trim()) params.set("search", search.trim());
      if (floor.trim()) params.set("floor", floor.trim());
      if (villa) params.set("villa", villa);
      const response = await fetch(`/api/admin/room-units?${params.toString()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Failed to load physical rooms");
      setData((await response.json()) as RoomUnitListResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load physical rooms");
    } finally {
      setLoading(false);
    }
  }, [floor, roomTypeId, search, status, villa]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const params = new URLSearchParams();
        if (roomTypeId) params.set("roomTypeId", roomTypeId);
        if (status) params.set("operationalStatus", status);
        if (search.trim()) params.set("search", search.trim());
        if (floor.trim()) params.set("floor", floor.trim());
        if (villa) params.set("villa", villa);
        const response = await fetch(`/api/admin/room-units?${params.toString()}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Failed to load physical rooms");
        const payload = (await response.json()) as RoomUnitListResponse;
        if (!active) return;
        setData(payload);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load physical rooms");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [floor, roomTypeId, search, status, villa]);

  const roomNameById = useMemo(() => new Map(rooms.map((r) => [r.id, r.name])), [rooms]);
  const floors = useMemo(
    () => [...new Set((data?.units ?? []).map((unit) => unit.floor).filter(Boolean))] as string[],
    [data]
  );

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          kicker="Inventory"
          title="Physical Rooms"
          subtitle="Manage individual rooms, room numbers and operational availability across your property."
        />
        <AdminLoadingSkeleton variant="table" rows={8} />
      </div>
    );
  }

  if (error && !data) {
    return <AdminErrorState title="Physical rooms unavailable" message={error} onRetry={load} />;
  }

  const counts = data?.counts ?? { total: 0, configured: 0, in_service: 0, out_of_service: 0, archived: 0 };
  const units = data?.units ?? [];

  const clearFilters = () => {
    setSearch("");
    setRoomTypeId("");
    setStatus("");
    setFloor("");
    setVilla("");
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Inventory"
        title="Physical Rooms"
        subtitle="Manage individual rooms, room numbers and operational availability across your property."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/rooms/units/new" className="admin-primary-button">
              <Plus className="h-4 w-4" /> Add physical room
            </Link>
            <Link href="/admin/rooms/units/bulk" className="admin-secondary-button">
              <Layers className="h-4 w-4" /> Add multiple rooms
            </Link>
            <Link href="/admin/rooms/ical" className="admin-secondary-button">
              Calendar Sync (iCal)
            </Link>
          </div>
        }
      />

      <ButtonNotice>
        {data?.inventoryV2Enabled
          ? "Inventory V2 is enabled in this environment. Live sellable availability uses physical unit nights."
          : "Inventory V2 is disabled. Configured physical rooms are not the same as legacy live sellable availability."}
      </ButtonNotice>

      <div className="admin-summary-strip">
        <Summary label="Configured non-archived" value={counts.configured ?? counts.total} />
        <Summary label="In service" value={counts.in_service} />
        <Summary label="Out of service" value={counts.out_of_service} />
        <Summary label="Archived" value={counts.archived} />
      </div>

      <article className="admin-ops-card p-4 md:p-5 space-y-4">
        <div className="physical-rooms-toolbar">
          <AdminSearchInput value={search} onChange={setSearch} placeholder="Search room number or internal name" />
          <select className="admin-input" value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)}>
            <option value="">All room types</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
          <select className="admin-input" value={floor} onChange={(e) => setFloor(e.target.value)}>
            <option value="">All floors</option>
            {floors.map((value) => (
              <option key={value} value={value}>
                Floor {value}
              </option>
            ))}
          </select>
          <select className="admin-input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="in_service">In service</option>
            <option value="out_of_service">Out of service</option>
            <option value="archived">Archived</option>
          </select>
          <select className="admin-input" value={villa} onChange={(e) => setVilla(e.target.value)}>
            <option value="">Villa inclusion</option>
            <option value="included">Included in villa</option>
            <option value="excluded">Not included</option>
          </select>
          <button type="button" className="admin-secondary-button" onClick={clearFilters}>
            Clear filters
          </button>
        </div>

        {units.length === 0 ? (
          <AdminEmptyState
            icon={Layers}
            title="No physical rooms yet"
            description="Room types describe what you sell; physical rooms are the individual units guests occupy. Add your first unit or generate a batch."
            action={
              <Link href="/admin/rooms/units/new" className="admin-primary-button">
                Add physical room
              </Link>
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="admin-ops-table">
                <thead>
                  <tr>
                    <th>Room number</th>
                    <th>Internal name</th>
                    <th>Room type</th>
                    <th>Floor</th>
                    <th>Operational status</th>
                    <th>Villa inclusion</th>
                    <th>Upcoming allocation</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {units.map((unit) => (
                    <UnitRow key={unit.id} unit={unit} roomName={roomNameById.get(unit.roomTypeId) ?? "—"} />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="md:hidden space-y-3">
              {units.map((unit) => (
                <UnitCard key={unit.id} unit={unit} roomName={roomNameById.get(unit.roomTypeId) ?? "—"} />
              ))}
            </div>
          </>
        )}
      </article>

      <Link href="/admin/rooms/readiness" className="text-sm font-semibold" style={{ color: "var(--ops-primary)" }}>
        View inventory readiness
      </Link>
    </div>
  );
}

function allocationLabel(unit: SerializedRoomUnit) {
  if (unit.upcomingAllocation === "allocated") return "Upcoming allocation";
  if (unit.upcomingAllocation === "unknown") return "Unknown mapping";
  return "None verified";
}

function villaLabel(unit: SerializedRoomUnit) {
  if (unit.villaInclusion === "included") return "Included";
  if (unit.villaInclusion === "excluded") return "Excluded";
  return "Unknown mapping";
}

function UnitRow({ unit, roomName }: { unit: SerializedRoomUnit; roomName: string }) {
  return (
    <tr>
      <td className="font-semibold">{unit.roomNumber}</td>
      <td>{unit.internalName || "—"}</td>
      <td>{roomName}</td>
      <td>{unit.floor || "—"}</td>
      <td>
        <AdminStatusBadge status={unit.operationalStatus} label={statusLabel(unit.operationalStatus)} dot />
      </td>
      <td>{villaLabel(unit)}</td>
      <td>{allocationLabel(unit)}</td>
      <td className="text-right">
        <Link href={`/admin/rooms/units/${unit.id}`} className="text-sm font-semibold" style={{ color: "var(--ops-primary)" }}>
          Manage
        </Link>
      </td>
    </tr>
  );
}

function UnitCard({ unit, roomName }: { unit: SerializedRoomUnit; roomName: string }) {
  return (
    <article className="admin-ops-card p-4 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-bold text-lg">{unit.roomNumber}</p>
          <p className="text-sm" style={{ color: "var(--ops-muted)" }}>
            {roomName}
          </p>
        </div>
        <AdminStatusBadge status={unit.operationalStatus} label={statusLabel(unit.operationalStatus)} dot />
      </div>
      <p className="text-sm">{unit.internalName || "No internal name"}</p>
      <p className="text-sm">{villaLabel(unit)} · {allocationLabel(unit)}</p>
      <Link href={`/admin/rooms/units/${unit.id}`} className="admin-secondary-button w-full justify-center">
        View details
      </Link>
    </article>
  );
}

function statusLabel(status: SerializedRoomUnit["operationalStatus"]) {
  if (status === "in_service") return "In service";
  if (status === "out_of_service") return "Out of service";
  return "Archived";
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <div className="admin-summary-stat">
      <p className="text-xs" style={{ color: "var(--ops-muted)" }}>
        {label}
      </p>
      <p className="text-xl font-bold">{value}</p>
    </div>
  );
}

function ButtonNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 items-start p-3 rounded-lg text-sm" style={{ background: "#fff7ed", color: "#9a3412" }}>
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}
