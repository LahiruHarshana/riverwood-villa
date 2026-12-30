"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";
import {
  formatMappingApprovalLabel,
  normalizeMappingApprovalStatus,
} from "@/lib/admin/inventory-mapping-ui";
import type { SerializedRoomUnit } from "@/components/admin/physical-rooms/types";

type MappingRow = {
  roomTypeId: string;
  roomName: string;
  slug: string;
  bookingCount: number;
  activeLegacyBlocks: number;
  configuredUnits: number;
  proposedUnitIds: string[];
  approvalStatus?: string | null;
  conflictCount: number;
  mappingVersion: number;
  approvedAt?: string;
  approvedBy?: string;
  history?: Array<{ mappingVersion?: number; approvalStatus?: string; actorUid?: string; at?: string; reason?: string }>;
};

function MappingStatusBadge({ approvalStatus }: { approvalStatus?: string | null }) {
  const status = normalizeMappingApprovalStatus(approvalStatus);
  return (
    <AdminStatusBadge
      status={status === "approved" ? "published" : status}
      label={formatMappingApprovalLabel(status)}
    />
  );
}

export function InventoryMappingPage() {
  const [rows, setRows] = useState<MappingRow[]>([]);
  const [units, setUnits] = useState<SerializedRoomUnit[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [proposed, setProposed] = useState<string[]>([]);
  const [report, setReport] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const conflictsOnly =
        typeof window !== "undefined" && new URLSearchParams(window.location.search).get("conflicts") === "1";
      const [mappingRes, unitsRes] = await Promise.all([
        fetch(`/api/admin/inventory-mapping${conflictsOnly ? "?conflicts=1" : ""}`, { cache: "no-store" }),
        fetch("/api/admin/room-units", { cache: "no-store" }),
      ]);
      if (!mappingRes.ok) throw new Error("Failed to load mapping");
      const data = (await mappingRes.json()) as { rows: MappingRow[] };
      setRows(data.rows);
      if (unitsRes.ok) {
        const unitData = (await unitsRes.json()) as { units: SerializedRoomUnit[] };
        setUnits(unitData.units);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const conflictsOnly =
          typeof window !== "undefined" && new URLSearchParams(window.location.search).get("conflicts") === "1";
        const [mappingRes, unitsRes] = await Promise.all([
          fetch(`/api/admin/inventory-mapping${conflictsOnly ? "?conflicts=1" : ""}`, { cache: "no-store" }),
          fetch("/api/admin/room-units", { cache: "no-store" }),
        ]);
        if (!mappingRes.ok) throw new Error("Failed to load mapping");
        const data = (await mappingRes.json()) as { rows: MappingRow[] };
        if (!active) return;
        setRows(data.rows);
        if (unitsRes.ok) {
          const unitData = (await unitsRes.json()) as { units: SerializedRoomUnit[] };
          setUnits(unitData.units);
        }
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
  }, []);

  const selected = rows.find((row) => row.roomTypeId === selectedId) ?? null;
  const typeUnits = useMemo(() => {
    const owned = units.filter((unit) => unit.roomTypeId === selectedId);
    const ownedIds = new Set(owned.map((unit) => unit.id));
    const foreignProposed = units.filter((unit) => proposed.includes(unit.id) && !ownedIds.has(unit.id));
    return [...owned, ...foreignProposed];
  }, [proposed, selectedId, units]);
  const conflictDetails = useMemo(() => {
    if (!selected) return [];
    return selected.proposedUnitIds.flatMap((unitId) => {
      const owners = rows.filter((row) => row.roomTypeId !== selected.roomTypeId && row.proposedUnitIds.includes(unitId));
      if (owners.length === 0) return [];
      const unit = units.find((item) => item.id === unitId);
      return [
        {
          unitId,
          roomNumber: unit?.roomNumber || unitId,
          owners: owners.map((owner) => owner.roomName),
        },
      ];
    });
  }, [rows, selected, units]);

  const openRow = (row: MappingRow) => {
    setSelectedId(row.roomTypeId);
    setProposed(row.proposedUnitIds);
    setMessage(null);
  };

  const saveProposal = async (approvalStatus: "draft" | "needs_review" | "approved") => {
    if (!selected) return;
    setMessage(null);
    const response = await fetch("/api/admin/inventory-mapping", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomTypeId: selected.roomTypeId,
        proposedUnitIds: proposed,
        approvalStatus,
        mappingVersion: selected.mappingVersion,
      }),
    });
    const data = (await response.json()) as { error?: string; row?: MappingRow };
    if (!response.ok) {
      setMessage(data.error || "Mapping update failed");
      return;
    }
    await load();
    if (data.row) openRow(data.row);
    setMessage(approvalStatus === "approved" ? "Mapping approved in this isolated environment." : "Proposed mapping saved.");
  };

  const validate = async () => {
    const response = await fetch("/api/admin/inventory-mapping/validate", { method: "POST" });
    const data = (await response.json()) as {
      orphanBookings: number;
      duplicateAssignments: number;
      unmappedListings: number;
    };
    setReport(
      `Dry-run: ${data.unmappedListings} unmapped listings · ${data.orphanBookings} orphan booking groups · ${data.duplicateAssignments} duplicate assignments`
    );
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <AdminPageHeader kicker="Inventory" title="Inventory Mapping" subtitle="Reconcile legacy listings with physical rooms." />
        <AdminLoadingSkeleton variant="table" rows={6} />
      </div>
    );
  }

  if (error) return <AdminErrorState title="Inventory mapping" message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Inventory"
        title="Inventory Mapping"
        subtitle="Map legacy room listings to physical inventory before any V2 migration. Approvals are never inferred automatically."
      />
      {report ? <p className="text-sm">{report}</p> : null}
      {message ? <p className="text-sm">{message}</p> : null}
      <div className="flex gap-2">
        <button type="button" className="admin-secondary-button" onClick={validate}>
          Run dry-run validation
        </button>
      </div>
      <div className="hidden overflow-x-auto admin-ops-card p-2 md:block" data-testid="mapping-desktop-table">
        <table className="admin-ops-table">
          <thead>
            <tr>
              <th>Room listing</th>
              <th>Bookings</th>
              <th>Legacy blocks</th>
              <th>Units</th>
              <th>Status</th>
              <th>Conflicts</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.roomTypeId} className={row.conflictCount > 0 ? "bg-red-50/80" : undefined}>
                <td>
                  <p className="font-semibold">{row.roomName}</p>
                  <p className="text-xs font-mono">{row.slug}</p>
                </td>
                <td>{row.bookingCount}</td>
                <td>{row.activeLegacyBlocks}</td>
                <td>{row.configuredUnits}</td>
                <td>
                  <MappingStatusBadge approvalStatus={row.approvalStatus} />
                </td>
                <td>{row.conflictCount}</td>
                <td>
                  <button type="button" className="room-wizard-link" onClick={() => openRow(row)}>
                    Review mapping
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 md:hidden" data-testid="mapping-mobile-cards">
        {rows.map((row) => (
          <article key={`mobile-${row.roomTypeId}`} className="admin-ops-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{row.roomName}</p>
                <p className="text-xs font-mono">{row.slug}</p>
              </div>
              <MappingStatusBadge approvalStatus={row.approvalStatus} />
            </div>
            <dl className="admin-reservation-card-meta">
              <div>
                <dt>Bookings</dt>
                <dd>{row.bookingCount}</dd>
              </div>
              <div>
                <dt>Legacy blocks</dt>
                <dd>{row.activeLegacyBlocks}</dd>
              </div>
              <div>
                <dt>Units</dt>
                <dd>{row.configuredUnits}</dd>
              </div>
              <div>
                <dt>Conflicts</dt>
                <dd>{row.conflictCount}</dd>
              </div>
            </dl>
            <button type="button" className="room-wizard-link" onClick={() => openRow(row)}>
              Review mapping
            </button>
          </article>
        ))}
      </div>

      {selected ? (
        <article className="admin-ops-card p-4 md:p-6 space-y-4">
          <h2 className="font-semibold">{selected.roomName}</h2>
          <p className="text-sm">Bookings: {selected.bookingCount} · Legacy blocks: {selected.activeLegacyBlocks}</p>
          {selected.conflictCount > 0 ? (
            <div className="space-y-2">
              <p className="text-sm text-red-700">This proposal has {selected.conflictCount} conflict(s). Ambiguous historical allocations are not inferred.</p>
              <ul className="text-sm text-red-800 space-y-1">
                {conflictDetails.map((detail) => (
                  <li key={detail.unitId}>
                    {detail.roomNumber} is also proposed for {detail.owners.join(", ")}. Correct the mapping before approval.
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <ul className="space-y-2">
            {typeUnits.map((unit) => (
              <li key={unit.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={proposed.includes(unit.id)}
                    onChange={() =>
                      setProposed((current) =>
                        current.includes(unit.id) ? current.filter((id) => id !== unit.id) : [...current, unit.id]
                      )
                    }
                  />
                  <span className="font-mono">{unit.roomNumber}</span>
                  <span>{unit.operationalStatus.replace(/_/g, " ")}</span>
                  {unit.roomTypeId !== selectedId ? <span className="text-red-700">Belongs to another room type</span> : null}
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="admin-secondary-button" onClick={() => void saveProposal("draft")}>
              Save proposed mapping
            </button>
            <button type="button" className="admin-primary-button" onClick={() => void saveProposal("approved")}>
              Approve eligible mapping
            </button>
          </div>
          <div className="text-sm space-y-1">
            <p>Approval state: {selected.approvalStatus || "unmapped"}</p>
            <p>Approved by: {selected.approvedBy || "—"}</p>
            <p>Approved at: {selected.approvedAt || "—"}</p>
            {(selected.history ?? []).map((entry, index) => (
              <p key={`${entry.at}-${index}`}>
                History: v{entry.mappingVersion ?? 0} · {entry.approvalStatus} · {entry.actorUid || "system"} · {entry.reason || ""}
              </p>
            ))}
          </div>
        </article>
      ) : null}
    </div>
  );
}
