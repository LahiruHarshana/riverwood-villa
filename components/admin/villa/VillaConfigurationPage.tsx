"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminSearchInput } from "@/components/admin/ui/AdminSearchInput";
import { useRooms } from "@/hooks/useRooms";
import type { SerializedRoomUnit } from "@/components/admin/physical-rooms/types";

type VillaConfig = {
  id: string;
  name: string;
  publicDisplayName?: string;
  description?: string;
  enabled: boolean;
  includedUnitIds: string[];
  excludedUnitIds: string[];
  mappingApproved: boolean;
  configurationVersion: number;
  maxGuests?: number;
};

export function VillaConfigurationPage() {
  const { rooms } = useRooms();
  const [config, setConfig] = useState<VillaConfig | null>(null);
  const [units, setUnits] = useState<SerializedRoomUnit[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [name, setName] = useState("Entire Villa");
  const [publicName, setPublicName] = useState("Riverwood Villa");
  const [description, setDescription] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [configRes, unitsRes] = await Promise.all([
        fetch("/api/admin/villa-configuration", { cache: "no-store" }),
        fetch("/api/admin/room-units", { cache: "no-store" }),
      ]);
      if (!configRes.ok || !unitsRes.ok) throw new Error("Failed to load villa configuration");
      const configJson = (await configRes.json()) as { configuration: VillaConfig | null };
      const unitsJson = (await unitsRes.json()) as { units: SerializedRoomUnit[] };
      setUnits(unitsJson.units);
      const current = configJson.configuration;
      setConfig(current);
      setName(current?.name ?? "Entire Villa");
      setPublicName(current?.publicDisplayName ?? "Riverwood Villa");
      setDescription(current?.description ?? "");
      setSelected(new Set(current?.includedUnitIds ?? []));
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
        const [configRes, unitsRes] = await Promise.all([
          fetch("/api/admin/villa-configuration", { cache: "no-store" }),
          fetch("/api/admin/room-units", { cache: "no-store" }),
        ]);
        if (!configRes.ok || !unitsRes.ok) throw new Error("Failed to load villa configuration");
        const configJson = (await configRes.json()) as { configuration: VillaConfig | null };
        const unitsJson = (await unitsRes.json()) as { units: SerializedRoomUnit[] };
        if (!active) return;
        setUnits(unitsJson.units);
        const current = configJson.configuration;
        setConfig(current);
        setName(current?.name ?? "Entire Villa");
        setPublicName(current?.publicDisplayName ?? "Riverwood Villa");
        setDescription(current?.description ?? "");
        setSelected(new Set(current?.includedUnitIds ?? []));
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

  const toggle = (unitId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  };

  const grouped = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = units.filter((unit) => {
      if (!query) return true;
      return unit.roomNumber.toLowerCase().includes(query) || (unit.internalName ?? "").toLowerCase().includes(query);
    });
    const map = new Map<string, SerializedRoomUnit[]>();
    for (const unit of filtered) {
      const list = map.get(unit.roomTypeId) ?? [];
      list.push(unit);
      map.set(unit.roomTypeId, list);
    }
    return map;
  }, [search, units]);

  const selectedUnits = units.filter((unit) => selected.has(unit.id));
  const warnings = [
    ...selectedUnits.filter((unit) => unit.operationalStatus === "archived").map((unit) => `${unit.roomNumber} is archived and remains selected until an administrator removes it.`),
    ...selectedUnits.filter((unit) => unit.operationalStatus === "out_of_service").map((unit) => `${unit.roomNumber} is not in service.`),
    ...[...selected].filter((id) => !units.some((unit) => unit.id === id)).map((id) => `Invalid unit reference ${id}.`),
  ];

  const save = async () => {
    setMessage(null);
    const includedUnitIds = [...selected];
    const excludedUnitIds = units.filter((unit) => !selected.has(unit.id)).map((unit) => unit.id);
    const response = await fetch("/api/admin/villa-configuration", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        publicDisplayName: publicName,
        description,
        enabled: false,
        includedUnitIds,
        excludedUnitIds,
        mappingApproved: false,
        configurationVersion: config?.configurationVersion,
      }),
    });
    const data = (await response.json()) as { error?: string; configuration?: VillaConfig };
    if (!response.ok) {
      setMessage(data.error || "Save failed");
      return;
    }
    setConfig(data.configuration ?? null);
    setMessage("Villa configuration saved. Public activation remains disabled.");
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <AdminPageHeader kicker="Inventory" title="Entire Villa" subtitle="Shared inventory configuration." />
        <AdminLoadingSkeleton variant="table" rows={6} />
      </div>
    );
  }

  if (error) return <AdminErrorState title="Entire villa" message={error} onRetry={load} />;

  const roomName = (id: string) => rooms.find((room) => room.id === id)?.name ?? "Unknown room type";

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Inventory"
        title="Entire Villa"
        subtitle="Select physical rooms that must be available together. Individual and villa bookings share the same units."
      />
      {message ? <p className="text-sm">{message}</p> : null}

      <article className="admin-ops-card p-4 md:p-6 space-y-4">
        <h2 className="font-semibold">Villa identity</h2>
        <label className="block space-y-1">
          <span className="admin-field-label">Configuration name</span>
          <input className="admin-input" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="admin-field-label">Public display name</span>
          <input className="admin-input" value={publicName} onChange={(e) => setPublicName(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="admin-field-label">Optional description</span>
          <textarea className="admin-input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <p className="text-sm" style={{ color: "var(--ops-muted)" }}>
          Public entire-villa activation stays disabled. Saving this screen does not create a separate inventory pool.
        </p>
      </article>

      <article className="admin-ops-card p-4 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Physical room selection</h2>
          <button
            type="button"
            className="admin-secondary-button"
            onClick={() => setSelected(new Set(units.filter((unit) => unit.operationalStatus !== "archived").map((unit) => unit.id)))}
          >
            Select all eligible rooms
          </button>
        </div>
        <AdminSearchInput value={search} onChange={setSearch} placeholder="Search rooms" />
        {[...grouped.entries()].map(([roomTypeId, group]) => (
          <section key={roomTypeId} className="space-y-2">
            <h3 className="text-sm font-semibold">{roomName(roomTypeId)}</h3>
            <ul className="space-y-2">
              {group.map((unit) => (
                <li key={unit.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={selected.has(unit.id)} onChange={() => toggle(unit.id)} />
                    <span className="font-mono">{unit.roomNumber}</span>
                    <span>{unit.internalName || "No internal name"}</span>
                    <span style={{ color: "var(--ops-muted)" }}>{unit.operationalStatus.replace(/_/g, " ")}</span>
                    {unit.operationalStatus === "archived" ? <span className="text-amber-800">Archived</span> : null}
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="text-sm">Included: {selected.size} · Excluded: {units.length - selectedUnits.length}</p>
      </article>

      <article className="admin-ops-card p-4 md:p-6 space-y-2 text-sm">
        <h2 className="font-semibold">Inventory summary</h2>
        <p>Total configured physical rooms: {units.filter((unit) => unit.operationalStatus !== "archived").length}</p>
        <p>Selected physical rooms: {selectedUnits.length}</p>
        <p>In-service selected rooms: {selectedUnits.filter((unit) => unit.operationalStatus === "in_service").length}</p>
        <p>Out-of-service selected rooms: {selectedUnits.filter((unit) => unit.operationalStatus === "out_of_service").length}</p>
        {(() => {
          const selectedTypes = [...new Set(selectedUnits.map((unit) => unit.roomTypeId))]
            .map((id) => rooms.find((room) => room.id === id))
            .filter((room): room is NonNullable<typeof room> => Boolean(room));
          const bedroomsReliable = selectedTypes.length > 0 && selectedTypes.every((room) => Number.isFinite(room.bedrooms));
          const bathroomsReliable = selectedTypes.length > 0 && selectedTypes.every((room) => Number.isFinite(room.bathrooms));
          const guestsReliable = selectedTypes.length > 0 && selectedTypes.every((room) => Number.isFinite(room.maxGuests));
          return (
            <>
              <p>
                Bedroom count:{" "}
                {bedroomsReliable
                  ? selectedTypes.reduce((sum, room) => sum + room.bedrooms, 0)
                  : "Not available from current room-type records"}
              </p>
              <p>
                Bathroom count:{" "}
                {bathroomsReliable
                  ? selectedTypes.reduce((sum, room) => sum + room.bathrooms, 0)
                  : "Not available from current room-type records"}
              </p>
              <p>
                Maximum guests:{" "}
                {guestsReliable
                  ? selectedTypes.reduce((sum, room) => sum + room.maxGuests, 0)
                  : "Not available from current room-type records"}
              </p>
            </>
          );
        })()}
        <p>Bedroom, bathroom and guest capacity are shown only when reliable room-type data is available. Missing values are not invented.</p>
      </article>

      <article className="admin-ops-card p-4 md:p-6 space-y-2 text-sm">
        <h2 className="font-semibold">Configuration warnings</h2>
        {selectedUnits.some((unit) => unit.operationalStatus !== "in_service") ? (
          <p>One or more selected rooms are not in service.</p>
        ) : null}
        {warnings.length === 0 ? <p>No configuration warnings for the current selection.</p> : warnings.map((warning) => <p key={warning}>{warning}</p>)}
        <p>Existing unavailable units are never removed automatically from a saved villa configuration.</p>
      </article>

      <article className="admin-ops-card p-4 md:p-6 space-y-2 text-sm">
        <h2 className="font-semibold">Shared inventory explanation</h2>
        <p>An individual room booking must prevent overlapping entire-villa availability for the same dates.</p>
        <p>An entire-villa booking must allocate every included physical unit atomically.</p>
        <p>Existing reservation allocation snapshots are preserved. This screen does not rewrite historical bookings.</p>
      </article>

      <button type="button" className="admin-primary-button" onClick={save}>
        Save configuration
      </button>
    </div>
  );
}
