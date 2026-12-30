"use client";

import { useEffect, useState } from "react";
import { Settings } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminCard } from "@/components/admin/ui/AdminCard";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import {
  fetchBookingSettings,
  fetchBookingSettingsHistory,
  previewBookingSettingsRequest,
  saveBookingSettingsRequest,
} from "@/lib/admin/booking-settings-client";
import { ReservationRequestError } from "@/lib/admin/reservation-client";

type SettingsForm = {
  confirmationMode: "manual" | "automatic";
  pendingHoldEnabled: boolean;
  pendingHoldDurationHours: number | null;
  pendingHoldExtendable: boolean;
  autoExpirePending: boolean;
  multiRoomEnabled: boolean;
  entireVillaEnabled: boolean;
  minStayNights: number;
  maxStayNights: number;
  allowSameDayBooking: boolean;
  reservationLeadTimeHours: number;
  propertyTimezone: "Asia/Colombo";
  checkInTime: string | null;
  checkOutTime: string | null;
  adultAgeMin: number | null;
  baseCurrency: "USD" | "LKR";
  supportedCurrencies: Array<"USD" | "LKR">;
  exchangeRates: Array<{ from: "USD" | "LKR"; to: "USD" | "LKR"; rate: string; updatedAt: string }>;
  paymentMethods: Array<"pay_at_property" | "bank_transfer">;
  depositEnabled: boolean;
  depositPercent: number | null;
  taxPercent: number | null;
  serviceChargePercent: number | null;
  childPolicy: {
    childAgeMax: number | null;
    infantAgeMax: number | null;
    childrenCountTowardMaxGuests: boolean;
    infantsCountTowardMaxGuests: boolean;
  };
  cancellationPolicy: { summary: string | null; freeCancelHours: number | null; penaltyPercent: number | null };
  noShowPolicy: { summary: string | null; penaltyPercent: number | null };
  bankTransfer: {
    bankName: string | null;
    accountName: string | null;
    accountNumber: string | null;
    branch: string | null;
    instructions: string | null;
  };
  notifications: {
    emailGuestOnCreate: boolean;
    emailGuestOnConfirm: boolean;
    emailGuestOnCancel: boolean;
    whatsappAdminOnCreate: boolean;
  };
  physicalMappingApproved: boolean;
  inventoryMigrationReconciled: boolean;
  featureFlags: { inventoryV2Ready: boolean };
  activation: {
    publicBookingPolicyEnabled: boolean;
    automaticConfirmationActivated: boolean;
    publicRatePlansActivated: boolean;
  };
  version: number;
  schemaVersion: number;
};

type PolicyRow = {
  key: string;
  label: string;
  state: string;
  savedValue: string;
  appliesTo: string;
  publicActive: boolean;
};

function emptyToNull(value: string): string | null {
  return value.trim() ? value : null;
}

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function BookingSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [policies, setPolicies] = useState<PolicyRow[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const [history, setHistory] = useState<Array<{ id: string; actorUid: string; nextVersion: number; createdAt: string; changes: Array<{ field: string }> }>>([]);
  const [preview, setPreview] = useState<{ missing: string[]; scenarios: Array<{ id: string; title: string; result: string }> } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fxRate, setFxRate] = useState("");

  const load = async () => {
    const payload = (await fetchBookingSettings()) as {
      settings: SettingsForm;
      policies: PolicyRow[];
      notices: string[];
    };
    setForm(payload.settings);
    setPolicies(payload.policies);
    setNotices(payload.notices);
    const historyPayload = (await fetchBookingSettingsHistory()) as { events: typeof history };
    setHistory(historyPayload.events);
    const usdLkr = payload.settings.exchangeRates.find((rate) => rate.from === "USD" && rate.to === "LKR");
    setFxRate(usdLkr?.rate || "");
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const payload = (await fetchBookingSettings()) as {
          settings: SettingsForm;
          policies: PolicyRow[];
          notices: string[];
        };
        if (!active) return;
        setForm(payload.settings);
        setPolicies(payload.policies);
        setNotices(payload.notices);
        const historyPayload = (await fetchBookingSettingsHistory()) as { events: typeof history };
        if (!active) return;
        setHistory(historyPayload.events);
        const usdLkr = payload.settings.exchangeRates.find((rate) => rate.from === "USD" && rate.to === "LKR");
        setFxRate(usdLkr?.rate || "");
        setError(null);
      } catch (err) {
        if (active) setError((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const update = (patch: Partial<SettingsForm>) => {
    setForm((current) => (current ? { ...current, ...patch } : current));
  };

  const currentPayload = () => {
    if (!form) return null;
    const exchangeRates = fxRate.trim()
      ? [{ from: "USD" as const, to: "LKR" as const, rate: fxRate.trim(), updatedAt: new Date().toISOString() }]
      : [];
    return { ...form, exchangeRates };
  };

  const runPreview = async () => {
    const settings = currentPayload();
    if (!settings) return;
    try {
      setSaving(true);
      setError(null);
      setPreview((await previewBookingSettingsRequest({ settings })) as typeof preview);
    } catch (err) {
      setError(err instanceof ReservationRequestError ? err.message : (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    const settings = currentPayload();
    if (!settings) return;
    try {
      setSaving(true);
      setError(null);
      await saveBookingSettingsRequest({
        expectedVersion: form?.version ?? 0,
        confirm,
        settings,
      });
      setConfirm(false);
      await load();
    } catch (err) {
      setError(err instanceof ReservationRequestError ? err.message : (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <AdminLoadingSkeleton variant="table" rows={8} />;
  if (error && !form) return <AdminErrorState title="Failed to load booking settings" message={error} />;
  if (!form) return <AdminErrorState title="Booking settings unavailable" message="No settings document was returned." />;

  return (
    <div className="booking-settings-page">
      <AdminPageHeader
        kicker="Settings"
        title="Booking settings"
        subtitle="Configure saved booking rules. Saving does not activate Inventory V2, public rate plans, automatic confirmation, or new public booking behavior."
      />

      {notices.map((notice) => (
        <p key={notice} className="text-sm" data-testid="settings-notice">
          {notice}
        </p>
      ))}
      {error ? (
        <div className="calendar-conflict" role="alert" data-testid="settings-error">
          {error}
        </div>
      ) : null}

      <AdminCard>
        <h2 className="text-base font-semibold">Current policy status</h2>
        <div className="settings-policy-table" data-testid="settings-policy-status">
          {policies.map((row) => (
            <div key={row.key} className="settings-policy-row">
              <strong>{row.label}</strong>
              <span>{row.state}</span>
              <span>{row.savedValue}</span>
              <span>{row.appliesTo}</span>
              <span>{row.publicActive ? "Active for public booking" : "Not an active public-booking rule"}</span>
            </div>
          ))}
        </div>
      </AdminCard>

      <AdminCard>
        <h2 className="text-base font-semibold">Reservation confirmation</h2>
        <label className="admin-field-label">
          Confirmation mode
          <select
            className="admin-input"
            value={form.confirmationMode}
            onChange={(event) => update({ confirmationMode: event.target.value as "manual" | "automatic" })}
          >
            <option value="manual">Manual</option>
            <option value="automatic">Automatic (saved only)</option>
          </select>
        </label>
        <label className="admin-field-label">
          <input
            type="checkbox"
            checked={form.pendingHoldEnabled}
            onChange={(event) => update({ pendingHoldEnabled: event.target.checked })}
          />{" "}
          Pending holds enabled
        </label>
        <label className="admin-field-label">
          Hold duration hours
          <input
            className="admin-input"
            value={form.pendingHoldDurationHours ?? ""}
            onChange={(event) => update({ pendingHoldDurationHours: numberOrNull(event.target.value) })}
          />
        </label>
        <label className="admin-field-label">
          <input
            type="checkbox"
            checked={form.autoExpirePending}
            onChange={(event) => update({ autoExpirePending: event.target.checked })}
          />{" "}
          Auto-expire pending holds
        </label>
      </AdminCard>

      <AdminCard>
        <h2 className="text-base font-semibold">Stay times and occupancy</h2>
        <p className="text-sm">Times use Asia/Colombo. Leave blank until the owner records them.</p>
        <label className="admin-field-label">
          Check-in time
          <input
            className="admin-input"
            value={form.checkInTime ?? ""}
            onChange={(event) => update({ checkInTime: emptyToNull(event.target.value) })}
          />
        </label>
        <label className="admin-field-label">
          Check-out time
          <input
            className="admin-input"
            value={form.checkOutTime ?? ""}
            onChange={(event) => update({ checkOutTime: emptyToNull(event.target.value) })}
          />
        </label>
        <label className="admin-field-label">
          Adult minimum age
          <input
            className="admin-input"
            value={form.adultAgeMin ?? ""}
            onChange={(event) => update({ adultAgeMin: numberOrNull(event.target.value) })}
          />
        </label>
        <label className="admin-field-label">
          Child age maximum
          <input
            className="admin-input"
            value={form.childPolicy.childAgeMax ?? ""}
            onChange={(event) =>
              update({ childPolicy: { ...form.childPolicy, childAgeMax: numberOrNull(event.target.value) } })
            }
          />
        </label>
        <label className="admin-field-label">
          Infant age maximum
          <input
            className="admin-input"
            value={form.childPolicy.infantAgeMax ?? ""}
            onChange={(event) =>
              update({ childPolicy: { ...form.childPolicy, infantAgeMax: numberOrNull(event.target.value) } })
            }
          />
        </label>
        <label className="admin-field-label">
          Minimum stay nights
          <input
            className="admin-input"
            value={form.minStayNights}
            onChange={(event) => update({ minStayNights: Number(event.target.value) })}
          />
        </label>
        <label className="admin-field-label">
          Maximum stay nights
          <input
            className="admin-input"
            value={form.maxStayNights}
            onChange={(event) => update({ maxStayNights: Number(event.target.value) })}
          />
        </label>
        <label className="admin-field-label">
          <input
            type="checkbox"
            checked={form.multiRoomEnabled}
            onChange={(event) => update({ multiRoomEnabled: event.target.checked })}
          />{" "}
          Individual multi-room booking option
        </label>
        <label className="admin-field-label">
          <input
            type="checkbox"
            checked={form.entireVillaEnabled}
            onChange={(event) => update({ entireVillaEnabled: event.target.checked })}
          />{" "}
          Entire-villa booking option
        </label>
      </AdminCard>

      <AdminCard>
        <h2 className="text-base font-semibold">Payments, currency and charges</h2>
        <label className="admin-field-label">
          <input
            type="checkbox"
            checked={form.paymentMethods.includes("pay_at_property")}
            onChange={(event) =>
              update({
                paymentMethods: event.target.checked
                  ? Array.from(new Set([...form.paymentMethods, "pay_at_property"]))
                  : form.paymentMethods.filter((method) => method !== "pay_at_property"),
              })
            }
          />{" "}
          Pay at Property
        </label>
        <label className="admin-field-label">
          <input
            type="checkbox"
            checked={form.paymentMethods.includes("bank_transfer")}
            onChange={(event) =>
              update({
                paymentMethods: event.target.checked
                  ? Array.from(new Set([...form.paymentMethods, "bank_transfer"]))
                  : form.paymentMethods.filter((method) => method !== "bank_transfer"),
              })
            }
          />{" "}
          Bank Transfer
        </label>
        <label className="admin-field-label">
          Base currency
          <select
            className="admin-input"
            value={form.baseCurrency}
            onChange={(event) => update({ baseCurrency: event.target.value as "USD" | "LKR" })}
          >
            <option value="USD">USD</option>
            <option value="LKR">LKR</option>
          </select>
        </label>
        <label className="admin-field-label">
          Approved USD to LKR rate
          <input className="admin-input" value={fxRate} onChange={(event) => setFxRate(event.target.value)} />
        </label>
        <label className="admin-field-label">
          Tax percent
          <input
            className="admin-input"
            value={form.taxPercent ?? ""}
            onChange={(event) => update({ taxPercent: numberOrNull(event.target.value) })}
          />
        </label>
        <label className="admin-field-label">
          Service charge percent
          <input
            className="admin-input"
            value={form.serviceChargePercent ?? ""}
            onChange={(event) => update({ serviceChargePercent: numberOrNull(event.target.value) })}
          />
        </label>
        <label className="admin-field-label">
          <input
            type="checkbox"
            checked={form.depositEnabled}
            onChange={(event) =>
              update({
                depositEnabled: event.target.checked,
                depositPercent: event.target.checked ? form.depositPercent : null,
              })
            }
          />{" "}
          Deposit required
        </label>
        <label className="admin-field-label">
          Deposit percent
          <input
            className="admin-input"
            value={form.depositPercent ?? ""}
            onChange={(event) => update({ depositPercent: numberOrNull(event.target.value) })}
          />
        </label>
        <label className="admin-field-label">
          Bank name
          <input
            className="admin-input"
            value={form.bankTransfer.bankName ?? ""}
            onChange={(event) =>
              update({ bankTransfer: { ...form.bankTransfer, bankName: emptyToNull(event.target.value) } })
            }
          />
        </label>
        <label className="admin-field-label">
          Account number
          <input
            className="admin-input"
            value={form.bankTransfer.accountNumber ?? ""}
            onChange={(event) =>
              update({ bankTransfer: { ...form.bankTransfer, accountNumber: emptyToNull(event.target.value) } })
            }
          />
        </label>
      </AdminCard>

      <AdminCard>
        <h2 className="text-base font-semibold">Cancellation, no-show and notifications</h2>
        <label className="admin-field-label">
          Cancellation summary
          <input
            className="admin-input"
            value={form.cancellationPolicy.summary ?? ""}
            onChange={(event) =>
              update({ cancellationPolicy: { ...form.cancellationPolicy, summary: emptyToNull(event.target.value) } })
            }
          />
        </label>
        <label className="admin-field-label">
          Cancellation penalty percent
          <input
            className="admin-input"
            value={form.cancellationPolicy.penaltyPercent ?? ""}
            onChange={(event) =>
              update({
                cancellationPolicy: { ...form.cancellationPolicy, penaltyPercent: numberOrNull(event.target.value) },
              })
            }
          />
        </label>
        <label className="admin-field-label">
          No-show summary
          <input
            className="admin-input"
            value={form.noShowPolicy.summary ?? ""}
            onChange={(event) => update({ noShowPolicy: { ...form.noShowPolicy, summary: emptyToNull(event.target.value) } })}
          />
        </label>
        <label className="admin-field-label">
          <input
            type="checkbox"
            checked={form.notifications.emailGuestOnCreate}
            onChange={(event) =>
              update({ notifications: { ...form.notifications, emailGuestOnCreate: event.target.checked } })
            }
          />{" "}
          Email guest on create
        </label>
        <label className="admin-field-label">
          <input
            type="checkbox"
            checked={form.notifications.whatsappAdminOnCreate}
            onChange={(event) =>
              update({ notifications: { ...form.notifications, whatsappAdminOnCreate: event.target.checked } })
            }
          />{" "}
          WhatsApp admin on create
        </label>
      </AdminCard>

      <AdminCard>
        <label className="admin-field-label">
          <input type="checkbox" checked={confirm} onChange={(event) => setConfirm(event.target.checked)} /> I confirm
          these changes affect new bookings only and do not rewrite historical totals or existing holds.
        </label>
        <div className="flex gap-2 mt-3">
          <button type="button" className="admin-btn admin-btn-secondary" disabled={saving} onClick={() => void runPreview()}>
            Preview effective policy
          </button>
          <button type="button" className="admin-btn admin-btn-primary" disabled={saving || !confirm} onClick={() => void save()}>
            Save settings
          </button>
        </div>
      </AdminCard>

      {preview ? (
        <AdminCard>
          <h2 className="text-base font-semibold">Effective-policy preview</h2>
          <p className="text-sm">Preview creates no booking, allocation, payment or notification.</p>
          {preview.missing.length ? (
            <ul data-testid="settings-preview-missing">
              {preview.missing.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
          <div data-testid="settings-preview">
            {preview.scenarios.map((scenario) => (
              <div key={scenario.id} className="mt-3">
                <strong>{scenario.title}</strong>
                <p className="text-sm">{scenario.result}</p>
              </div>
            ))}
          </div>
        </AdminCard>
      ) : null}

      <AdminCard>
        <h2 className="text-base font-semibold">Change history</h2>
        {history.length ? (
          <ul data-testid="settings-history">
            {history.map((event) => (
              <li key={event.id}>
                Version {event.nextVersion} by {event.actorUid} · {event.changes.map((change) => change.field).join(", ") || "no field changes"}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">
            <Settings className="inline h-4 w-4" /> No saved changes yet.
          </p>
        )}
      </AdminCard>
    </div>
  );
}
