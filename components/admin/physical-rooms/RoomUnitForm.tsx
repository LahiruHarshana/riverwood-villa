"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useRooms } from "@/hooks/useRooms";
import type { SerializedRoomUnit } from "@/components/admin/physical-rooms/types";

type Props = {
  mode: "create" | "edit";
  initial?: SerializedRoomUnit;
};

export function RoomUnitForm({ mode, initial }: Props) {
  const router = useRouter();
  const { rooms } = useRooms();
  const [roomTypeId, setRoomTypeId] = useState(initial?.roomTypeId ?? "");
  const [roomNumber, setRoomNumber] = useState(initial?.roomNumber ?? "");
  const [internalName, setInternalName] = useState(initial?.internalName ?? "");
  const [floor, setFloor] = useState(initial?.floor ?? "");
  const [operationalStatus, setOperationalStatus] = useState(initial?.operationalStatus ?? "in_service");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = {
        roomTypeId,
        roomNumber,
        internalName: internalName || undefined,
        floor: floor || undefined,
        operationalStatus,
        notes: notes || undefined,
        version: initial?.version,
      };
      const response = await fetch(
        mode === "create" ? "/api/admin/room-units" : `/api/admin/room-units/${initial?.id}`,
        {
          method: mode === "create" ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      );
      const payload = (await response.json()) as { error?: string; unit?: { id: string } };
      if (!response.ok) throw new Error(payload.error || "Save failed");
      router.push(`/admin/rooms/units/${payload.unit?.id ?? initial?.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6 max-w-2xl">
      <AdminPageHeader
        kicker="Inventory"
        title={mode === "create" ? "Add physical room" : "Edit physical room"}
        subtitle="Room numbers must be unique across the property."
      />
      {error ? (
        <p className="text-sm" style={{ color: "#b42318" }}>
          {error}
        </p>
      ) : null}
      <div className="admin-ops-card p-4 md:p-6 space-y-4">
        <Field label="Room type">
          <select className="admin-input" required value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)}>
            <option value="">Select room type</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Room number">
          <input className="admin-input" required value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} />
        </Field>
        <Field label="Internal display name">
          <input className="admin-input" value={internalName} onChange={(e) => setInternalName(e.target.value)} />
        </Field>
        <Field label="Floor or section">
          <input className="admin-input" value={floor} onChange={(e) => setFloor(e.target.value)} />
        </Field>
        <Field label="Operational status">
          <select
            className="admin-input"
            value={operationalStatus}
            onChange={(e) => setOperationalStatus(e.target.value as SerializedRoomUnit["operationalStatus"])}
          >
            <option value="in_service">In service</option>
            <option value="out_of_service">Out of service</option>
            <option value="archived">Archived</option>
          </select>
        </Field>
        {mode === "create" ? (
          <Field label="Internal notes">
            <textarea className="admin-input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        ) : null}
        <div className="flex gap-2">
          <button type="submit" className="admin-primary-button" disabled={busy}>
            {busy ? "Saving…" : "Save room"}
          </button>
          <button type="button" className="admin-secondary-button" onClick={() => router.back()}>
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="admin-field-label">{label}</span>
      {children}
    </label>
  );
}