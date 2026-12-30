"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminButton } from "@/components/admin/ui/AdminButton";
import { fetchRatePlanCatalog, fetchRatePlans, previewPricingRequest } from "@/lib/admin/rate-plan-client";
import { formatMinorMoney } from "@/lib/admin/format";

function plusDays(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function money(amount: unknown, currency: string) {
  if (amount == null || amount === "") return "—";
  return formatMinorMoney(Number(amount), currency);
}

export function PricingPreviewPage() {
  const searchParams = useSearchParams();
  const [rooms, setRooms] = useState<Array<{ id: string; name: string }>>([]);
  const [villa, setVilla] = useState<{ id: string; name: string } | null>(null);
  const [plans, setPlans] = useState<Array<{ id: string; publicName: string }>>([]);
  const [roomTypeId, setRoomTypeId] = useState("");
  const [useVilla, setUseVilla] = useState(false);
  const [checkIn, setCheckIn] = useState(plusDays(10));
  const [checkOut, setCheckOut] = useState(plusDays(13));
  const [bookingDate, setBookingDate] = useState(plusDays(0));
  const [guests, setGuests] = useState("2");
  const [adults, setAdults] = useState("2");
  const [children, setChildren] = useState("0");
  const [infants, setInfants] = useState("0");
  const [childAges, setChildAges] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [catalog, list] = await Promise.all([fetchRatePlanCatalog(), fetchRatePlans({ lifecycleStatus: "all" })]);
      if (!active) return;
      setRooms(catalog.rooms);
      setVilla(catalog.villa);
      setPlans(list.plans);
      if (catalog.rooms[0]) setRoomTypeId(catalog.rooms[0].id);
      const planId = searchParams.get("planId");
      if (planId) setSelected([planId]);
    })();
    return () => {
      active = false;
    };
  }, [searchParams]);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload = {
        accommodation: useVilla && villa
          ? { kind: "entire_villa", villaConfigurationId: villa.id }
          : { kind: "room_type", roomTypeId },
        checkIn,
        checkOut,
        bookingDate,
        guests: Number(guests),
        adults: Number(adults),
        children: Number(children),
        infants: Number(infants),
        childAges: childAges
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean)
          .map((value) => Number(value)),
        currency,
        ratePlanIds: selected.length ? selected : undefined,
      };
      setResult(await previewPricingRequest(payload));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  };

  const rows = ((result?.results as Array<Record<string, unknown>>) || []);
  const quoteCurrency = String(result?.currency || currency);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Rates & Availability"
        title="Pricing Preview"
        subtitle="Test commercial rates without creating a booking."
      />
      <div className="rate-plan-notice" data-testid="pricing-preview-notice">
        Pricing preview only. No inventory is held and no booking is created.
      </div>
      <article className="admin-ops-card p-4 md:p-5 grid gap-3 md:grid-cols-2">
        <label className="admin-field-label">Room type
          <select className="admin-input" value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)} disabled={useVilla}>
            {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>
        {villa ? (
          <label className="flex items-center gap-2 text-sm mt-6">
            <input type="checkbox" checked={useVilla} onChange={(e) => setUseVilla(e.target.checked)} />
            Preview entire villa ({villa.name})
          </label>
        ) : null}
        <label className="admin-field-label">Check-in<input className="admin-input" type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} /></label>
        <label className="admin-field-label">Check-out<input className="admin-input" type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} /></label>
        <label className="admin-field-label">Booking date<input className="admin-input" type="date" value={bookingDate} onChange={(e) => setBookingDate(e.target.value)} /></label>
        <label className="admin-field-label">Guests<input className="admin-input" value={guests} onChange={(e) => setGuests(e.target.value)} /></label>
        <label className="admin-field-label">Adults<input className="admin-input" value={adults} onChange={(e) => setAdults(e.target.value)} /></label>
        <label className="admin-field-label">Children<input className="admin-input" value={children} onChange={(e) => setChildren(e.target.value)} /></label>
        <label className="admin-field-label">Infants<input className="admin-input" value={infants} onChange={(e) => setInfants(e.target.value)} /></label>
        <label className="admin-field-label">Child ages<input className="admin-input" value={childAges} onChange={(e) => setChildAges(e.target.value)} placeholder="Required when children are charged" /></label>
        <label className="admin-field-label">Currency
          <select className="admin-input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="USD">USD</option>
            <option value="LKR">LKR</option>
          </select>
        </label>
        <fieldset className="md:col-span-2">
          <legend className="admin-field-label">Rate plans</legend>
          <div className="flex flex-wrap gap-2">
            {plans.map((plan) => (
              <label key={plan.id} className="text-sm flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={selected.includes(plan.id)}
                  onChange={(e) => setSelected(e.target.checked ? [...selected, plan.id] : selected.filter((id) => id !== plan.id))}
                />
                {plan.publicName}
              </label>
            ))}
          </div>
        </fieldset>
        <AdminButton loading={busy} onClick={() => void run()}>Calculate preview</AdminButton>
      </article>
      {error ? <p className="text-sm" style={{ color: "var(--ops-danger)" }}>{error}</p> : null}
      {result ? (
        <div className="space-y-4" data-testid="pricing-preview-results">
          <p className="text-sm">{String(result.availabilityClaim)}</p>
          <p className="text-sm">{String(result.notice)}</p>
          <div className="rate-plan-table-wrap keep-on-mobile admin-ops-card" data-testid="rate-comparison-table">
            <table className="rate-plan-table">
              <thead>
                <tr>
                  <th>Rate plan</th>
                  <th>Eligibility</th>
                  <th>Nightly</th>
                  <th>Nights</th>
                  <th>Total</th>
                  <th>Deposit</th>
                  <th>Remaining</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const deposit = row.deposit as { requiredDepositMinor?: number; remainingAmountMinor?: number } | null;
                  return (
                    <tr key={String(row.ratePlanId)}>
                      <td>{String(row.publicName)}</td>
                      <td>{row.eligible ? "Eligible" : "Ineligible"}</td>
                      <td>{row.eligible ? money(row.quotedNightlyMinor, quoteCurrency) : "—"}</td>
                      <td>{String(row.nights ?? "—")}</td>
                      <td>{row.eligible ? money(row.totalMinor, quoteCurrency) : "—"}</td>
                      <td>{row.eligible ? money(deposit?.requiredDepositMinor ?? 0, quoteCurrency) : "—"}</td>
                      <td>{row.eligible ? money(deposit?.remainingAmountMinor ?? 0, quoteCurrency) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="rate-compare-grid">
            {rows.map((row) => {
              const taxes = row.taxes as { state?: string; amountMinor?: number | null } | undefined;
              const service = row.serviceCharges as { state?: string; amountMinor?: number | null } | undefined;
              const deposit = row.deposit as { requiredDepositMinor?: number; remainingAmountMinor?: number; prepayment?: string } | null;
              const fx = row.fx as { missing?: boolean; from?: string; to?: string; rate?: string } | null;
              const breakdown = (row.nightlyBreakdown as Array<{
                dateKey: string;
                amountMinor: number;
                baseRateMinor?: number;
                season?: { name?: string } | null;
                weekend?: { applied?: boolean; adjustmentLabel?: string | null } | null;
                dailyOverride?: { amountMinor?: number } | null;
                derivedAdjustment?: string | null;
                occupancyExtrasMinor?: number;
                finalNightlyMinor?: number;
                source?: string;
              }>) || [];
              const restrictions = row.restrictions as Record<string, unknown> | undefined;
              return (
                <article key={String(row.ratePlanId)} className="admin-ops-card p-4 space-y-1" data-testid={row.eligible ? "eligible-rate" : "ineligible-rate"}>
                  <h2 className="font-semibold">{String(row.publicName)}</h2>
                  {row.eligible ? (
                    <>
                      <p>Base nightly {money(row.baseNightlyMinor, String(row.planCurrency || quoteCurrency))}</p>
                      <p>Parent rate {row.parentPlanName ? `${String(row.parentPlanName)} · ${money(row.parentNightlyMinor, String(row.planCurrency || quoteCurrency))}` : "None"}</p>
                      <p>Adjustment {String(row.adjustmentLabel || "None")}</p>
                      <p>Nightly {money(row.quotedNightlyMinor, quoteCurrency)}</p>
                      <p>Nights {String(row.nights)}</p>
                      <p data-testid="stay-subtotal">Stay subtotal {money(row.staySubtotalMinor ?? row.accommodationSubtotalMinor, quoteCurrency)}</p>
                      <p>Occupancy extras {money(row.occupancyExtrasMinor ?? 0, quoteCurrency)}</p>
                      <p>Taxes: {String(taxes?.state)}{taxes?.amountMinor != null ? ` · ${money(taxes.amountMinor, quoteCurrency)}` : ""}</p>
                      <p>Service charges: {String(service?.state)}{service?.amountMinor != null ? ` · ${money(service.amountMinor, quoteCurrency)}` : ""}</p>
                      <p data-testid="preview-total">Total {money(row.totalMinor, quoteCurrency)}</p>
                      <p>{row.totalKind === "complete_configured_total" ? "Complete configured total" : "Accommodation-only preview"}</p>
                      <p>Deposit {money(deposit?.requiredDepositMinor ?? 0, quoteCurrency)}</p>
                      <p>Remaining {money(deposit?.remainingAmountMinor ?? 0, quoteCurrency)}</p>
                      <p>Currency {quoteCurrency}</p>
                      {fx ? (
                        <p>
                          FX {fx.missing ? `missing ${fx.from} to ${fx.to}` : `${fx.from} to ${fx.to} at ${fx.rate}`}
                        </p>
                      ) : null}
                      <p>{String(row.cancellationSummary)}</p>
                      <p>{String((row.mealPlan as { label?: string })?.label || "")}</p>
                      <p className="text-sm">
                        Restrictions: min {String(restrictions?.minNights ?? "—")} · max {String(restrictions?.maxNights ?? "—")} · advance {String(restrictions?.minAdvanceDays ?? "—")}
                      </p>
                      {breakdown.length ? (
                        <div className="rate-plan-table-wrap keep-on-mobile" data-testid="nightly-price-breakdown">
                          <table className="rate-plan-table">
                            <thead>
                              <tr>
                                <th>Date</th>
                                <th>Base rate</th>
                                <th>Season</th>
                                <th>Weekend</th>
                                <th>Daily override</th>
                                <th>Derived</th>
                                <th>Occupancy</th>
                                <th>Final nightly</th>
                              </tr>
                            </thead>
                            <tbody>
                              {breakdown.map((night) => (
                                <tr key={night.dateKey}>
                                  <td>{night.dateKey}</td>
                                  <td>{money(night.baseRateMinor, quoteCurrency)}</td>
                                  <td>{night.season?.name || "—"}</td>
                                  <td>{night.weekend?.applied ? night.weekend.adjustmentLabel || "Applied" : "—"}</td>
                                  <td>{night.dailyOverride ? money(night.dailyOverride.amountMinor, quoteCurrency) : "—"}</td>
                                  <td>{night.derivedAdjustment || "—"}</td>
                                  <td>{money(night.occupancyExtrasMinor ?? 0, quoteCurrency)}</td>
                                  <td>{money(night.finalNightlyMinor ?? night.amountMinor, quoteCurrency)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <ul className="list-disc pl-5 text-sm" data-testid="ineligibility-reasons">
                      {((row.ineligibilityReasons as string[]) || []).map((reason) => <li key={reason}>{reason}</li>)}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
