"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";
import type { SerializedRoomUnit } from "@/components/admin/physical-rooms/types";

type DetailPayload = {
  unit: SerializedRoomUnit;
  parentRoomType?: { id: string; name: string; slug: string } | null;
  configurationReadiness?: string;
  upcomingAllocations?: Array<{ dateKey?: string; allocationType?: string }>;
  roomBlocks?: Array<{ dateKey?: string; source?: string; active?: boolean }>;
  history?: Array<{ at?: string; action?: string; actor?: string }>;
};

export function RoomUnitDetailPage({ unitId }: { unitId: string }) {
  const [detail, setDetail] = useState<DetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(`/api/admin/room-units/${unitId}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Failed to load physical room");
      setDetail((await response.json()) as DetailPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [unitId]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(`/api/admin/room-units/${unitId}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Failed to load physical room");
        const payload = (await response.json()) as DetailPayload;
        if (!active) return;
        setDetail(payload);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [unitId]);

  const changeStatus = async (path: "archive" | "restore") => {
    setMessage(null);
    const response = await fetch(`/api/admin/room-units/${unitId}/${path}`, { method: "POST" });
    const data = (await response.json()) as { error?: string; unit?: SerializedRoomUnit };
    if (!response.ok) {
      setMessage(data.error || "Status change failed. Existing or upcoming allocations may be protecting this room.");
      return;
    }
    await load();
    setMessage(path === "archive" ? "Room archived" : "Room restored to service");
  };

  if (loading) return <AdminLoadingSkeleton variant="table" rows={4} />;
  if (error || !detail?.unit) return <AdminErrorState title="Physical room" message={error || "Not found"} onRetry={load} />;

  const unit = detail.unit;

  return (
    <div className="space-y-6 max-w-3xl">
      <AdminPageHeader
        kicker="Inventory"
        title={`Room ${unit.roomNumber}`}
        subtitle={unit.internalName || "Physical room detail"}
        actions={
          <Link href={`/admin/rooms/units/${unit.id}/edit`} className="admin-secondary-button">
            Edit room
          </Link>
        }
      />
      {message ? <p className="text-sm">{message}</p> : null}
      <article className="admin-ops-card p-4 md:p-6 space-y-3 text-sm">
        <Row label="Room number" value={unit.roomNumber} />
        <Row label="Internal name" value={unit.internalName || "—"} />
        <Row
          label="Parent room type"
          value={
            detail.parentRoomType ? (
              <Link href={`/admin/rooms/${detail.parentRoomType.id}/edit`}>{detail.parentRoomType.name}</Link>
            ) : (
              "Unknown mapping"
            )
          }
        />
        <Row label="Floor" value={unit.floor || "—"} />
        <Row
          label="Operational status"
          value={<AdminStatusBadge status={unit.operationalStatus} label={unit.operationalStatus.replace(/_/g, " ")} dot />}
        />
        <Row label="Internal notes" value={unit.notes || "—"} />
        <Row label="Villa membership" value={unit.villaInclusion === "included" ? "Included" : unit.villaInclusion === "excluded" ? "Excluded" : "Unknown mapping"} />
        <Row label="Configuration readiness" value={detail.configurationReadiness || "Unknown mapping"} />
        <Row label="Version" value={String(unit.version)} />
      </article>

      <article className="admin-ops-card p-4 space-y-2 text-sm">
        <h2 className="font-semibold">Upcoming allocations</h2>
        {(detail.upcomingAllocations ?? []).length === 0 ? (
          <p>No verified upcoming allocations.</p>
        ) : (
          <ul>
            {detail.upcomingAllocations?.map((row, index) => (
              <li key={`${row.dateKey}-${index}`}>{row.dateKey} · {row.allocationType}</li>
            ))}
          </ul>
        )}
      </article>

      <article className="admin-ops-card p-4 space-y-2 text-sm">
        <h2 className="font-semibold">Relevant room blocks</h2>
        {(detail.roomBlocks ?? []).length === 0 ? (
          <p>No verified room blocks for the parent listing.</p>
        ) : (
          <ul>
            {detail.roomBlocks?.map((row, index) => (
              <li key={`${row.dateKey}-${index}`}>{row.dateKey || "Undated block"} · {row.source || "legacy block"}</li>
            ))}
          </ul>
        )}
      </article>

      <article className="admin-ops-card p-4 space-y-2 text-sm">
        <h2 className="font-semibold">Administrative change history</h2>
        {(detail.history ?? []).length === 0 ? (
          <p>No history recorded.</p>
        ) : (
          <ul>
            {detail.history?.map((row, index) => (
              <li key={`${row.at}-${index}`}>{row.at} · {row.action} · {row.actor || "system"}</li>
            ))}
          </ul>
        )}
      </article>

      <div className="flex flex-wrap gap-2">
        {unit.operationalStatus !== "archived" ? (
          <button type="button" className="admin-secondary-button" onClick={() => changeStatus("archive")}>
            Archive room
          </button>
        ) : (
          <button type="button" className="admin-primary-button" onClick={() => changeStatus("restore")}>
            Restore room
          </button>
        )}
        <Link href="/admin/rooms/units" className="admin-secondary-button">
          Back to list
        </Link>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b pb-2" style={{ borderColor: "var(--ops-border)" }}>
      <span style={{ color: "var(--ops-muted)" }}>{label}</span>
      <span className="font-medium text-right">{value}</span>
    </div>
  );
}
