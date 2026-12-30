"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useRooms } from "@/hooks/useRooms";
import { generateRoomNumbers } from "@/lib/inventory/room-number-batch";

export function BulkRoomCreateForm() {
  const router = useRouter();
  const { rooms } = useRooms();
  const [roomTypeId, setRoomTypeId] = useState("");
  const [quantity, setQuantity] = useState(4);
  const [prefix, setPrefix] = useState("A");
  const [startNumber, setStartNumber] = useState(1);
  const [padding, setPadding] = useState(2);
  const [floor, setFloor] = useState("");
  const [preview, setPreview] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<{ internalDuplicates: string[]; externalDuplicates: string[] } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const runPreview = async () => {
    setError(null);
    try {
      const response = await fetch("/api/admin/room-units/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preview: true,
          roomTypeId,
          batch: { quantity, prefix, startNumber, padding },
        }),
      });
      const data = (await response.json()) as {
        roomNumbers: string[];
        conflicts: { internalDuplicates: string[]; externalDuplicates: string[] };
        error?: string;
      };
      if (!response.ok) throw new Error(data.error || "Preview failed");
      setPreview(data.roomNumbers);
      setConflicts(data.conflicts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    }
  };

  const confirmCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/room-units/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomTypeId,
          floor: floor || undefined,
          batch: { quantity, prefix, startNumber, padding, roomNumbers: preview },
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Create failed");
      router.push("/admin/rooms/units");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const localPreview = preview.length
    ? preview
    : generateRoomNumbers({ quantity, prefix, startNumber, padding });

  const conflictNumbers = new Set([
    ...(conflicts?.internalDuplicates ?? []),
    ...(conflicts?.externalDuplicates ?? []),
  ]);
  const hasPreviewConflicts =
    Boolean(conflicts) &&
    (conflicts!.internalDuplicates.length > 0 || conflicts!.externalDuplicates.length > 0);
  const previewValidated = preview.length > 0 && conflicts !== null;

  return (
    <div className="space-y-6 max-w-3xl">
      <AdminPageHeader
        kicker="Inventory"
        title="Add multiple rooms"
        subtitle="Generate room numbers, review conflicts, then confirm creation atomically."
      />
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <article className="admin-ops-card p-4 md:p-6 space-y-4">
        <label className="block space-y-1">
          <span className="admin-field-label">Room type</span>
          <select className="admin-input" value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)}>
            <option value="">Select room type</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Quantity" value={quantity} onChange={setQuantity} />
          <NumberField label="Start number" value={startNumber} onChange={setStartNumber} />
          <TextField label="Prefix" value={prefix} onChange={setPrefix} />
          <NumberField label="Padding" value={padding} onChange={setPadding} />
          <TextField label="Default floor" value={floor} onChange={setFloor} />
        </div>
        <button type="button" className="admin-secondary-button" onClick={runPreview} disabled={!roomTypeId}>
          Preview generated rooms
        </button>
      </article>

      <article className="admin-ops-card p-4 md:p-6 space-y-3">
        <h2 className="font-semibold">Preview</h2>
        <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm font-mono">
          {localPreview.map((num) => (
            <li
              key={num}
              className={`px-2 py-1 rounded border ${
                conflictNumbers.has(num) ? "bg-red-50 border-red-300 text-red-900" : "bg-slate-50"
              }`}
            >
              {num}
            </li>
          ))}
        </ul>
        {conflicts && (conflicts.internalDuplicates.length > 0 || conflicts.externalDuplicates.length > 0) ? (
          <p className="text-sm text-red-700">
            Conflicts detected — internal: {conflicts.internalDuplicates.join(", ") || "none"} · existing:{" "}
            {conflicts.externalDuplicates.join(", ") || "none"}
          </p>
        ) : (
          <p className="text-sm" style={{ color: "var(--ops-muted)" }}>
            No conflicts in the latest server preview.
          </p>
        )}
        <button
          type="button"
          className="admin-primary-button"
          disabled={busy || !roomTypeId || !preview.length || !previewValidated || hasPreviewConflicts}
          title={
            hasPreviewConflicts
              ? "Resolve room number conflicts before creating"
              : !previewValidated
                ? "Run preview validation before confirming"
                : undefined
          }
          onClick={confirmCreate}
        >
          {busy ? "Creating…" : "Confirm and create rooms"}
        </button>
      </article>
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="admin-field-label">{label}</span>
      <input
        type="number"
        className="admin-input"
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
      />
    </label>
  );
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block space-y-1">
      <span className="admin-field-label">{label}</span>
      <input className="admin-input" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}