"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AMENITY_CATEGORY_ORDER } from "@/lib/domain/amenities/types";

type AmenityRow = {
  id: string;
  key: string;
  displayName: string;
  category: string;
  active: boolean;
  usageCount: number;
  displayOrder: number;
};

export function AmenitiesAdminPage() {
  const [rows, setRows] = useState<AmenityRow[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | "true" | "false">("all");
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ displayName: "", category: "General", key: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (category) params.set("category", category);
    if (activeFilter !== "all") params.set("active", activeFilter);
    const response = await fetch(`/api/admin/room-amenities?${params}`);
    const data = (await response.json()) as { amenities?: AmenityRow[]; error?: string };
    if (!response.ok) throw new Error(data.error || "Failed to load amenities");
    setRows(data.amenities ?? []);
  }, [search, category, activeFilter]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await load();
      } catch (err: unknown) {
        if (active) setError(err instanceof Error ? err.message : "Load failed");
      }
    })();
    return () => {
      active = false;
    };
  }, [load]);

  const createAmenity = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/room-amenities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: form.displayName,
          category: form.category,
          key: form.key || undefined,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Create failed");
      setForm({ displayName: "", category: "General", key: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async (row: AmenityRow) => {
    const response = await fetch(`/api/admin/room-amenities/${row.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: row.active ? "archive" : "restore" }),
    });
    if (!response.ok) {
      const data = (await response.json()) as { error?: string };
      setError(data.error || "Update failed");
      return;
    }
    await load();
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <AdminPageHeader
        kicker="Inventory"
        title="Amenities catalog"
        subtitle="Reusable facilities for room types. Archived amenities remain referenced by existing rooms."
      />
      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      <article className="admin-ops-card p-4 space-y-3">
        <MotionToolbar>
          <div className="room-wizard-search flex-1">
            <Search className="h-4 w-4" />
            <input className="admin-input" placeholder="Search amenities" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="admin-input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {AMENITY_CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select className="admin-input" value={activeFilter} onChange={(e) => setActiveFilter(e.target.value as typeof activeFilter)}>
            <option value="all">Active + archived</option>
            <option value="true">Active only</option>
            <option value="false">Archived only</option>
          </select>
        </MotionToolbar>
      </article>

      <article className="admin-ops-card p-4 space-y-3">
        <h2 className="font-semibold">Add custom amenity</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <input className="admin-input" placeholder="Display name" value={form.displayName} onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))} />
          <select className="admin-input" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
            {AMENITY_CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input className="admin-input" placeholder="Key (optional)" value={form.key} onChange={(e) => setForm((f) => ({ ...f, key: e.target.value }))} />
        </div>
        <button type="button" className="admin-primary-button" disabled={!form.displayName || busy} onClick={createAmenity}>
          <Plus className="h-4 w-4" /> Add amenity
        </button>
      </article>

      <article className="admin-ops-card overflow-x-auto">
        <table className="admin-table w-full text-sm">
          <thead>
            <tr>
              <th>Name</th>
              <th>Category</th>
              <th>Usage</th>
              <th>Order</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <div className="font-medium">{row.displayName}</div>
                  <div className="text-xs text-slate-500">{row.key}</div>
                </td>
                <td>{row.category}</td>
                <td>{row.usageCount}</td>
                <td>{row.displayOrder}</td>
                <td>{row.active ? "Active" : "Archived"}</td>
                <td>
                  <button type="button" className="admin-secondary-button" onClick={() => toggleArchive(row)}>
                    {row.active ? "Archive" : "Restore"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-slate-500">No amenities match your filters.</p>}
      </article>
    </div>
  );
}

function MotionToolbar({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-3 md:flex-row md:items-center">{children}</div>;
}