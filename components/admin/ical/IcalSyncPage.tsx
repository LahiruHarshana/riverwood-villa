"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CalendarSync, Check, Copy, KeyRound, RefreshCw } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";

type IcalTargetItem = {
  targetType: "unit" | "room";
  targetId: string;
  label: string;
  sublabel: string;
  operationalStatus?: string;
  exportSlugOrId: string;
  icalImportUrl: string;
  icalSyncEnabled: boolean;
  hasExportToken: boolean;
  icalExportToken: string | null;
  icalLastSyncedAt: string | null;
  icalLastSyncStatus: "ok" | "error" | "skipped" | null;
  icalLastSyncError: string | null;
};

type IcalListResponse = {
  units: IcalTargetItem[];
  rooms: IcalTargetItem[];
};

type SyncResultResponse = {
  ok?: boolean;
  dryRun?: boolean;
  syncedCount?: number;
  nightsAdded?: number;
  nightsReleased?: number;
  conflicts?: Array<{ unitId: string; dateKey: string; existingAllocationType: string }>;
  errors?: Array<{ label: string; error: string }>;
  error?: string;
};

function syncStatusValue(status: IcalTargetItem["icalLastSyncStatus"]): string {
  if (status === "ok") return "active";
  if (status === "error") return "cancelled";
  if (status === "skipped") return "draft";
  return "inactive";
}

function IcalTargetCard({
  item,
  origin,
  onSaved,
}: {
  item: IcalTargetItem;
  origin: string;
  onSaved: () => Promise<void>;
}) {
  const [importUrl, setImportUrl] = useState(item.icalImportUrl);
  const [enabled, setEnabled] = useState(item.icalSyncEnabled);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const exportUrl = item.icalExportToken
    ? `${origin}/api/ical/export/${item.exportSlugOrId}?token=${item.icalExportToken}`
    : null;

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/ical", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: item.targetType,
          targetId: item.targetId,
          icalImportUrl: importUrl,
          icalSyncEnabled: enabled,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setFeedback({ kind: "error", text: data.error || "Failed to save iCal settings." });
        return;
      }
      await onSaved();
      setFeedback({ kind: "ok", text: "Saved iCal settings." });
    } catch (err) {
      setFeedback({ kind: "error", text: err instanceof Error ? err.message : "Failed to save." });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateToken = async () => {
    setGeneratingToken(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/ical/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: item.targetType,
          targetId: item.targetId,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setFeedback({ kind: "error", text: data.error || "Failed to generate export token." });
        return;
      }
      await onSaved();
      setFeedback({ kind: "ok", text: "Export token updated. Paste the new URL into Booking.com." });
    } catch (err) {
      setFeedback({ kind: "error", text: err instanceof Error ? err.message : "Failed to generate token." });
    } finally {
      setGeneratingToken(false);
    }
  };

  const handleSync = async (dryRun: boolean) => {
    setSyncing(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/ical/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dryRun,
          targetType: item.targetType,
          targetId: item.targetId,
        }),
      });
      const data = (await response.json()) as SyncResultResponse;
      if (!response.ok) {
        setFeedback({ kind: "error", text: data.error || "Sync failed." });
        return;
      }
      await onSaved();
      const firstError = data.errors?.[0]?.error;
      if (firstError) {
        setFeedback({ kind: "error", text: firstError });
        return;
      }
      const prefix = dryRun ? "Dry-run preview" : "Sync complete";
      setFeedback({
        kind: "ok",
        text: `${prefix}: +${data.nightsAdded ?? 0} nights, -${data.nightsReleased ?? 0} released, ${data.conflicts?.length ?? 0} conflicts.`,
      });
    } catch (err) {
      setFeedback({ kind: "error", text: err instanceof Error ? err.message : "Sync failed." });
    } finally {
      setSyncing(false);
    }
  };

  const copyExportUrl = async () => {
    if (!exportUrl) return;
    await navigator.clipboard.writeText(exportUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <article className="admin-ops-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold" style={{ color: "var(--ops-text)" }}>
            {item.label}
          </h3>
          <p className="text-xs" style={{ color: "var(--ops-muted)" }}>
            {item.sublabel}
            {item.operationalStatus ? ` · ${item.operationalStatus}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <AdminStatusBadge
            status={syncStatusValue(item.icalLastSyncStatus)}
            label={item.icalLastSyncStatus ? `Sync: ${item.icalLastSyncStatus}` : "Never synced"}
          />
          {item.icalLastSyncedAt && (
            <span className="text-xs" style={{ color: "var(--ops-muted)" }}>
              {new Date(item.icalLastSyncedAt).toLocaleString()}
            </span>
          )}
        </div>
      </div>

      {item.icalLastSyncError && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
          Last sync error: {item.icalLastSyncError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium" style={{ color: "var(--ops-text)" }}>
            Booking.com / OTA Import URL (HTTPS .ics)
          </span>
          <input
            type="url"
            value={importUrl}
            onChange={(e) => setImportUrl(e.target.value)}
            placeholder="https://admin.booking.com/hotel/hoteladmin/ical.html?t=..."
            className="admin-input w-full"
          />
        </label>

        <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <span>Enable automatic inbound iCal sync</span>
        </label>
      </div>

      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: "var(--ops-border)" }}>
        <span className="text-xs font-medium block" style={{ color: "var(--ops-text)" }}>
          Website Export URL (paste into Booking.com Extranet → Rates & Availability → Sync calendars)
        </span>
        {exportUrl ? (
          <div className="flex flex-wrap items-center gap-2">
            <code
              className="text-xs px-2.5 py-1.5 rounded border flex-1 min-w-0 truncate"
              style={{ borderColor: "var(--ops-border)", background: "var(--ops-surface-muted)" }}
            >
              {exportUrl}
            </code>
            <button type="button" onClick={copyExportUrl} className="admin-secondary-button text-xs">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        ) : (
          <p className="text-xs" style={{ color: "var(--ops-muted)" }}>
            No export token generated yet.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="admin-primary-button text-xs"
        >
          {saving ? "Saving..." : "Save settings"}
        </button>
        <button
          type="button"
          onClick={handleGenerateToken}
          disabled={generatingToken}
          className="admin-secondary-button text-xs"
        >
          <KeyRound className="h-3.5 w-3.5" />
          {item.hasExportToken ? "Regenerate token" : "Generate export URL"}
        </button>
        <button
          type="button"
          onClick={() => void handleSync(true)}
          disabled={syncing || !item.icalSyncEnabled}
          className="admin-secondary-button text-xs"
        >
          Dry-run preview
        </button>
        <button
          type="button"
          onClick={() => void handleSync(false)}
          disabled={syncing || !item.icalSyncEnabled}
          className="admin-secondary-button text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
          Sync now
        </button>
      </div>

      {feedback && (
        <p className={`text-xs ${feedback.kind === "error" ? "text-red-600" : "text-emerald-700"}`}>
          {feedback.text}
        </p>
      )}
    </article>
  );
}

export function IcalSyncPage() {
  const [data, setData] = useState<IcalListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [globalSummary, setGlobalSummary] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const load = useCallback(async () => {
    try {
      setError(null);
      const response = await fetch("/api/admin/ical", { cache: "no-store" });
      if (!response.ok) throw new Error("Failed to load iCal configuration.");
      setData((await response.json()) as IcalListResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load iCal configuration.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/admin/ical", { cache: "no-store" });
        if (!response.ok) throw new Error("Failed to load iCal configuration.");
        const payload = (await response.json()) as IcalListResponse;
        if (!active) return;
        setData(payload);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load iCal configuration.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSyncAll = async (dryRun: boolean) => {
    setSyncingAll(true);
    setGlobalSummary(null);
    try {
      const response = await fetch("/api/admin/ical/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun }),
      });
      const result = (await response.json()) as SyncResultResponse;
      if (!response.ok) {
        setGlobalSummary(result.error || "Sync failed.");
        return;
      }
      await load();
      setGlobalSummary(
        `${dryRun ? "Dry-run" : "Sync"} finished: ${result.syncedCount ?? 0} feeds, +${result.nightsAdded ?? 0} added, -${result.nightsReleased ?? 0} released, ${result.conflicts?.length ?? 0} conflicts, ${result.errors?.length ?? 0} errors.`
      );
    } catch (err) {
      setGlobalSummary(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setSyncingAll(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          kicker="Inventory"
          title="Calendar Sync (iCal)"
          subtitle="Connect Booking.com and OTA .ics calendars to physical rooms and room types."
        />
        <AdminLoadingSkeleton variant="table" rows={6} />
      </div>
    );
  }

  if (error && !data) {
    return <AdminErrorState title="iCal Sync unavailable" message={error} onRetry={load} />;
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Inventory"
        title="Calendar Sync (iCal)"
        subtitle="Two-way RFC 5545 .ics calendar sync with Booking.com. Website bookings are never overwritten."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSyncAll(true)}
              disabled={syncingAll}
              className="admin-secondary-button"
            >
              Dry-run all
            </button>
            <button
              type="button"
              onClick={() => void handleSyncAll(false)}
              disabled={syncingAll}
              className="admin-primary-button"
            >
              <CalendarSync className="h-4 w-4" />
              {syncingAll ? "Syncing..." : "Sync all now"}
            </button>
            <Link href="/admin/rooms/units" className="admin-secondary-button">
              Back to Physical Rooms
            </Link>
          </div>
        }
      />

      {globalSummary && (
        <div className="admin-ops-card p-4 text-sm" style={{ color: "var(--ops-text)" }}>
          {globalSummary}
        </div>
      )}

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--ops-muted)" }}>
          Physical Rooms ({data?.units.length ?? 0})
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(data?.units ?? []).map((item) => (
            <IcalTargetCard
              key={`${item.targetId}:${item.icalImportUrl}:${item.icalSyncEnabled}`}
              item={item}
              origin={origin}
              onSaved={load}
            />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--ops-muted)" }}>
          Room Type Fallbacks ({data?.rooms.length ?? 0})
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(data?.rooms ?? []).map((item) => (
            <IcalTargetCard
              key={`${item.targetId}:${item.icalImportUrl}:${item.icalSyncEnabled}`}
              item={item}
              origin={origin}
              onSaved={load}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
