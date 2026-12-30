"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AdminButton } from "@/components/admin/ui/AdminButton";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import { RATE_PLAN_TEMPLATES, type RatePlanTemplateId } from "@/lib/domain/rate-plans/templates";
import { WEEKDAY_LABELS } from "@/lib/domain/rate-plans/types";
import { mealsForArrangement } from "@/lib/domain/rate-plans/meals";
import {
  createRatePlanRequest,
  fetchRatePlan,
  fetchRatePlanCatalog,
  fetchRatePlans,
  previewPricingRequest,
  RatePlanRequestError,
  setVillaBasePriceRequest,
  updateRatePlanRequest,
} from "@/lib/admin/rate-plan-client";
import { formatMinorMoney } from "@/lib/admin/format";
import {
  EMPTY_RATE_PLAN_FORM,
  formValuesToPayload,
  planToFormValues,
  ratePlanFormSchema,
  type RatePlanFormValues,
} from "@/lib/validation/rate-plan-form";

const STEPS = [
  "General Information",
  "Accommodation",
  "Pricing",
  "Meals and Inclusions",
  "Cancellation and Payment",
  "Booking Rules",
  "Review and Save",
];

type CatalogRoom = {
  id: string;
  name: string;
  thumbnail: string | null;
  pricePerNight: number;
  currency: string;
  maxGuests: number;
  publicationStatus: string;
  inventoryConfigurationStatus: string;
};

type CatalogVilla = {
  id: string;
  name: string;
  enabled: boolean;
  mappingApproved: boolean;
  maxGuests: number | null;
  basePriceMinor: number | null;
  currency: string;
  configurationComplete: boolean;
} | null;

export function RatePlanWizard({ mode, planId }: { mode: "create" | "edit"; planId?: string }) {
  const router = useRouter();
  const [step, setStep] = useState(mode === "create" ? 0 : 1);
  const [showTemplates, setShowTemplates] = useState(mode === "create");
  const [planRecordId, setPlanRecordId] = useState(planId);
  const [version, setVersion] = useState<number | undefined>();
  const [rooms, setRooms] = useState<CatalogRoom[]>([]);
  const [villa, setVilla] = useState<CatalogVilla>(null);
  const [parents, setParents] = useState<Array<{ id: string; publicName: string; lifecycleStatus: string }>>([]);
  const [roomSearch, setRoomSearch] = useState("");
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [villaPriceMajor, setVillaPriceMajor] = useState("");
  const [planLoaded, setPlanLoaded] = useState(mode !== "edit");

  const form = useForm<RatePlanFormValues>({
    resolver: zodResolver(ratePlanFormSchema),
    defaultValues: EMPTY_RATE_PLAN_FORM,
  });
  const values = useWatch({ control: form.control }) as RatePlanFormValues;

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [catalog, list] = await Promise.all([fetchRatePlanCatalog(), fetchRatePlans({ lifecycleStatus: "all" })]);
        if (!active) return;
        setRooms(catalog.rooms);
        setVilla(catalog.villa);
        setParents(list.plans.filter((plan: { id: string }) => plan.id !== planId));
        if (planId) {
          const detail = await fetchRatePlan(planId);
          if (!active) return;
          form.reset(planToFormValues(detail.plan));
          setVersion(detail.plan.version);
          setShowTemplates(false);
          setPlanLoaded(true);
        }
      } catch (error) {
        if (!active) return;
        setIssues([error instanceof Error ? error.message : "Unable to load this rate plan."]);
        setPlanLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [form, planId]);

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return rooms.filter((room) => !q || room.name.toLowerCase().includes(q));
  }, [rooms, roomSearch]);

  const applyTemplate = (id: RatePlanTemplateId) => {
    const template = RATE_PLAN_TEMPLATES.find((item) => item.id === id);
    if (!template) return;
    form.reset({
      ...EMPTY_RATE_PLAN_FORM,
      publicName: template.suggestedPublicName,
      internalName: template.suggestedInternalName,
      code: template.suggestedCode,
      pricingMode: template.suggestedPricingMode,
      mealArrangement: template.suggestedMealArrangement,
      mealDisplayName: template.name,
      includedMeals: mealsForArrangement(template.suggestedMealArrangement),
    });
    setShowTemplates(false);
    setStep(1);
  };

  const collectIssues = (targetStep = step) => {
    const current = form.getValues();
    const next: string[] = [];
    if (targetStep >= 1) {
      if (!current.publicName.trim()) next.push("Public rate plan name is required.");
      if (!current.code.trim()) next.push("Unique internal code is required.");
    }
    if (targetStep >= 2 && !current.applicableRoomTypeIds.length && !current.appliesToEntireVilla) {
      next.push("Select at least one room type or the entire villa.");
    }
    if (targetStep >= 3) {
      if (current.pricingMode === "independent") {
        for (const roomId of current.applicableRoomTypeIds) {
          if (!current.independentRateMajors[roomId]) next.push("Enter an independent nightly price for every selected room type.");
        }
        if (current.appliesToEntireVilla && !current.villaIndependentNightlyMajor) {
          next.push("Enter an explicit villa nightly price.");
        }
      }
      if ((current.pricingMode === "derived_percent" || current.pricingMode === "derived_fixed") && !current.parentRatePlanId) {
        next.push("Select a parent rate plan.");
      }
      if (current.pricingMode === "derived_percent" && (!current.adjustmentDirection || !current.adjustmentPercent)) {
        next.push("Enter a percentage adjustment and direction.");
      }
      if (current.pricingMode === "derived_fixed" && (!current.adjustmentDirection || !current.adjustmentAmountMajor)) {
        next.push("Enter a fixed adjustment amount and direction.");
      }
    }
    return next;
  };

  const persist = async () => {
    const payload = formValuesToPayload(form.getValues(), version);
    if (planRecordId) {
      const result = await updateRatePlanRequest(planRecordId, payload);
      setVersion(result.plan.version);
      setLastSavedAt(new Date().toLocaleTimeString());
      return result.plan;
    }
    const result = await createRatePlanRequest(payload);
    setPlanRecordId(result.plan.id);
    setVersion(result.plan.version);
    setLastSavedAt(new Date().toLocaleTimeString());
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `/admin/rates/plans/${result.plan.id}/edit`);
    }
    return result.plan;
  };

  const saveDraft = async () => {
    setBusy("draft");
    setIssues([]);
    try {
      await persist();
    } catch (error) {
      setIssues([error instanceof Error ? error.message : "Unable to save draft."]);
    } finally {
      setBusy(null);
    }
  };

  const saveAndContinue = async () => {
    const nextIssues = collectIssues(step);
    setIssues(nextIssues);
    if (nextIssues.length) return;
    setBusy("continue");
    try {
      await persist();
      const nextStep = Math.min(7, step + 1);
      setStep(nextStep);
      if (nextStep === 7) void runLivePreview();
    } catch (error) {
      const message = error instanceof RatePlanRequestError ? error.message : "Unable to save this step.";
      const details = error instanceof RatePlanRequestError && Array.isArray((error.details as { issues?: Array<{ message: string }> })?.issues)
        ? ((error.details as { issues: Array<{ message: string }> }).issues.map((item) => item.message))
        : [];
      setIssues([message, ...details]);
    } finally {
      setBusy(null);
    }
  };

  const saveConfiguration = async () => {
    const nextIssues = collectIssues(7);
    setIssues(nextIssues);
    if (nextIssues.length) return;
    setBusy("save");
    try {
      const plan = await persist();
      router.push(`/admin/rates/plans/${plan.id}`);
    } catch (error) {
      setIssues([error instanceof Error ? error.message : "Unable to save configuration."]);
    } finally {
      setBusy(null);
    }
  };

  const runLivePreview = async () => {
    if (!values.applicableRoomTypeIds[0] && !villa) {
      setPreview("Select accommodation before previewing a price.");
      return;
    }
    try {
      const saved = planRecordId ? await fetchRatePlan(planRecordId) : null;
      if (!saved) {
        setPreview("Save the draft first so the server can calculate a live preview.");
        return;
      }
      const checkIn = new Date();
      checkIn.setUTCDate(checkIn.getUTCDate() + 10);
      const checkOut = new Date(checkIn);
      checkOut.setUTCDate(checkOut.getUTCDate() + 3);
      const bookingDate = new Date().toISOString().slice(0, 10);
      const result = await previewPricingRequest({
        accommodation: values.appliesToEntireVilla && villa
          ? { kind: "entire_villa", villaConfigurationId: villa.id }
          : { kind: "room_type", roomTypeId: values.applicableRoomTypeIds[0] },
        checkIn: checkIn.toISOString().slice(0, 10),
        checkOut: checkOut.toISOString().slice(0, 10),
        bookingDate,
        guests: 2,
        currency: values.currency,
        ratePlanIds: [saved.plan.id],
      });
      const row = result.results[0];
      if (!row) {
        setPreview("No preview result was returned.");
        return;
      }
      setPreview(
        row.eligible
          ? `Server nightly ${formatMinorMoney(row.quotedNightlyMinor, row.currency)} · 3-night total ${formatMinorMoney(row.totalMinor, row.currency)}`
          : row.ineligibilityReasons.join(" ")
      );
    } catch (error) {
      setPreview(error instanceof Error ? error.message : "Preview failed.");
    }
  };

  if (mode === "edit" && !planLoaded) {
    return <AdminLoadingSkeleton rows={8} />;
  }

  if (showTemplates) {
    return (
      <div className="space-y-4" data-testid="rate-plan-templates">
        <div className="rate-plan-notice">
          Templates only suggest a starting structure. They do not invent prices, discounts, meals or cancellation terms, and they never create active plans.
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {RATE_PLAN_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              className="admin-ops-card p-4 text-left"
              onClick={() => applyTemplate(template.id)}
            >
              <h2 className="font-semibold">{template.name}</h2>
              <p className="text-sm mt-1" style={{ color: "var(--ops-muted)" }}>{template.description}</p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rate-plan-notice">
        Configuration only. Saving or activating a plan does not enable public booking.
      </div>
      <div className="rate-wizard-steps" aria-label="Rate plan steps">
        {STEPS.map((label, index) => (
          <button
            key={label}
            type="button"
            className={`rate-wizard-step ${step === index + 1 ? "is-active" : ""}`}
            onClick={() => {
              setStep(index + 1);
              if (index + 1 === 7) void runLivePreview();
            }}
          >
            {index + 1}. {label}
          </button>
        ))}
      </div>

      {issues.length ? (
        <div className="admin-ops-card p-4" role="alert" data-testid="rate-plan-validation">
          <p className="font-semibold">Please fix these issues</p>
          <ul className="list-disc pl-5 text-sm mt-2">
            {issues.map((issue, index) => (
              <li key={`${issue}-${index}`}>{issue}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {lastSavedAt ? <p className="text-xs" style={{ color: "var(--ops-muted)" }}>Last saved {lastSavedAt}</p> : null}

      {step === 1 ? (
        <section className="admin-ops-card p-4 md:p-5 space-y-3" data-testid="rate-step-general">
          <h2 className="admin-form-section-title">General Information</h2>
          <label className="admin-field-label">Public rate plan name<input className="admin-input" {...form.register("publicName")} /></label>
          <label className="admin-field-label">Internal name<input className="admin-input" {...form.register("internalName")} /></label>
          <label className="admin-field-label">Unique internal code<input className="admin-input" {...form.register("code")} /></label>
          <label className="admin-field-label">Description<textarea className="admin-input" rows={3} {...form.register("publicDescription")} /></label>
          <label className="admin-field-label">Internal notes<textarea className="admin-input" rows={3} {...form.register("internalNotes")} /></label>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="admin-ops-card p-4 md:p-5 space-y-3" data-testid="rate-step-accommodation">
          <h2 className="admin-form-section-title">Accommodation</h2>
          <input className="admin-input" value={roomSearch} onChange={(e) => setRoomSearch(e.target.value)} placeholder="Search room types" />
          <div className="space-y-2">
            {filteredRooms.map((room) => {
              const checked = values.applicableRoomTypeIds.includes(room.id);
              return (
                <label key={room.id} className="rate-room-pick">
                  {room.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={room.thumbnail} alt="" />
                  ) : (
                    <span className="rate-room-thumb" />
                  )}
                  <span>
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...values.applicableRoomTypeIds, room.id]
                            : values.applicableRoomTypeIds.filter((id) => id !== room.id);
                          form.setValue("applicableRoomTypeIds", next);
                        }}
                      />
                      <strong>{room.name}</strong>
                    </span>
                    <span className="block text-xs" style={{ color: "var(--ops-muted)" }}>
                      Base {room.currency} {Number(room.pricePerNight).toFixed(2)} · {room.maxGuests} guests · {room.publicationStatus} · inventory {room.inventoryConfigurationStatus}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          {villa ? (
            <label className="rate-room-pick" data-testid="villa-applicability">
              <span className="rate-room-thumb" />
              <span>
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={values.appliesToEntireVilla}
                    onChange={(e) => {
                      form.setValue("appliesToEntireVilla", e.target.checked);
                      form.setValue("villaConfigurationId", e.target.checked ? villa.id : null);
                    }}
                  />
                  <strong>{villa.name}</strong>
                </span>
                <span className="block text-xs" style={{ color: "var(--ops-muted)" }}>
                  Entire villa configuration · {villa.configurationComplete ? `base ${formatMinorMoney(villa.basePriceMinor, villa.currency)}` : "villa base rate not configured"} · public activation remains separate
                </span>
              </span>
            </label>
          ) : (
            <p className="text-sm">No entire villa configuration is available yet.</p>
          )}
          {villa && values.appliesToEntireVilla ? (
            <div className="space-y-2" data-testid="villa-rate-configuration">
              <label className="admin-field-label">Explicit villa nightly base price
                <input className="admin-input" value={villaPriceMajor} onChange={(e) => setVillaPriceMajor(e.target.value)} />
              </label>
              <AdminButton
                variant="secondary"
                onClick={() =>
                  void setVillaBasePriceRequest({
                    villaConfigurationId: villa.id,
                    basePriceMajor: Number(villaPriceMajor),
                    currency: values.currency,
                  }).then(() => fetchRatePlanCatalog().then((catalog) => setVilla(catalog.villa)))
                }
              >
                Save villa base price
              </AdminButton>
              <p className="text-xs" style={{ color: "var(--ops-muted)" }}>
                Villa prices are never inferred by summing room rates. Public villa activation remains separate.
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {step === 3 ? (
        <section className="admin-ops-card p-4 md:p-5 space-y-3" data-testid="rate-step-pricing">
          <h2 className="admin-form-section-title">Pricing</h2>
          <label className="admin-field-label">Currency
            <select className="admin-input" {...form.register("currency")}>
              <option value="USD">USD</option>
              <option value="LKR">LKR</option>
            </select>
          </label>
          <label className="admin-field-label">Pricing mode
            <select className="admin-input" {...form.register("pricingMode")}>
              <option value="room_base">Room base price</option>
              <option value="independent">Independent price</option>
              <option value="derived_percent">Derived percentage</option>
              <option value="derived_fixed">Derived fixed amount</option>
            </select>
          </label>
          {values.pricingMode === "independent"
            ? values.applicableRoomTypeIds.map((roomId) => {
                const room = rooms.find((item) => item.id === roomId);
                return (
                  <label key={roomId} className="admin-field-label">
                    Independent nightly price for {room?.name || roomId}
                    <input
                      className="admin-input"
                      value={values.independentRateMajors[roomId] || ""}
                      onChange={(e) =>
                        form.setValue("independentRateMajors", {
                          ...values.independentRateMajors,
                          [roomId]: e.target.value,
                        })
                      }
                    />
                  </label>
                );
              })
            : null}
          {values.pricingMode === "independent" && values.appliesToEntireVilla ? (
            <label className="admin-field-label">Independent villa nightly price
              <input className="admin-input" {...form.register("villaIndependentNightlyMajor")} />
            </label>
          ) : null}
          {values.pricingMode === "derived_percent" || values.pricingMode === "derived_fixed" ? (
            <>
              <label className="admin-field-label">Parent plan
                <select className="admin-input" {...form.register("parentRatePlanId")}>
                  <option value="">Select parent</option>
                  {parents.map((plan) => (
                    <option key={plan.id} value={plan.id}>{plan.publicName} ({plan.lifecycleStatus})</option>
                  ))}
                </select>
              </label>
              <label className="admin-field-label">Adjustment direction
                <select className="admin-input" {...form.register("adjustmentDirection")}>
                  <option value="">Select direction</option>
                  <option value="decrease">Decrease</option>
                  <option value="increase">Increase</option>
                </select>
              </label>
            </>
          ) : null}
          {values.pricingMode === "derived_percent" ? (
            <label className="admin-field-label">Percentage adjustment
              <input className="admin-input" {...form.register("adjustmentPercent")} />
            </label>
          ) : null}
          {values.pricingMode === "derived_fixed" ? (
            <label className="admin-field-label">Fixed adjustment amount
              <input className="admin-input" {...form.register("adjustmentAmountMajor")} />
            </label>
          ) : null}
          <AdminButton variant="secondary" onClick={() => void runLivePreview()}>Refresh server price preview</AdminButton>
          {preview ? <p data-testid="live-price-preview">{preview}</p> : null}
        </section>
      ) : null}

      {step === 4 ? (
        <section className="admin-ops-card p-4 md:p-5 space-y-3" data-testid="rate-step-meals">
          <h2 className="admin-form-section-title">Meals and Inclusions</h2>
          <label className="admin-field-label">Meal arrangement
            <select
              className="admin-input"
              {...form.register("mealArrangement")}
              onChange={(e) => {
                const arrangement = e.target.value as RatePlanFormValues["mealArrangement"];
                form.setValue("mealArrangement", arrangement);
                form.setValue("includedMeals", mealsForArrangement(arrangement));
              }}
            >
              <option value="room_only">Room only</option>
              <option value="breakfast">Breakfast included</option>
              <option value="lunch">Lunch included</option>
              <option value="dinner">Dinner included</option>
              <option value="half_board">Half board</option>
              <option value="full_board">Full board</option>
              <option value="all_inclusive">All inclusive</option>
              <option value="custom">Custom meal arrangement</option>
            </select>
          </label>
          <label className="admin-field-label">Display name<input className="admin-input" {...form.register("mealDisplayName")} /></label>
          <label className="admin-field-label">Guest-facing description<textarea className="admin-input" rows={3} {...form.register("mealGuestDescription")} /></label>
          <label className="admin-field-label">Internal notes<textarea className="admin-input" rows={2} {...form.register("mealInternalNotes")} /></label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" {...form.register("mealIncludedInNightlyRate")} /> Included in nightly rate
          </label>
          <label className="admin-field-label">Included services (one per line)
            <textarea className="admin-input" rows={3} {...form.register("includedServicesText")} />
          </label>
        </section>
      ) : null}

      {step === 5 ? (
        <section className="admin-ops-card p-4 md:p-5 space-y-3" data-testid="rate-step-policies">
          <h2 className="admin-form-section-title">Cancellation and Payment</h2>
          <label className="admin-field-label">Cancellation policy
            <select className="admin-input" {...form.register("cancellationType")}>
              <option value="free">Free cancellation</option>
              <option value="non_refundable">Non-refundable</option>
              <option value="partially_refundable">Partially refundable</option>
              <option value="custom">Custom cancellation terms</option>
            </select>
          </label>
          <label className="admin-field-label">Days before arrival
            <input className="admin-input" {...form.register("cancellationDays")} />
          </label>
          <label className="admin-field-label">Penalty after cutoff
            <select className="admin-input" {...form.register("cancellationPenaltyType")}>
              <option value="none">No penalty</option>
              <option value="percent">Percentage penalty</option>
              <option value="first_night">First-night penalty</option>
              <option value="fixed_amount">Fixed-amount penalty</option>
              <option value="full_stay">Full-stay penalty</option>
            </select>
          </label>
          <label className="admin-field-label">Percentage penalty<input className="admin-input" {...form.register("cancellationPercent")} /></label>
          <label className="admin-field-label">Fixed penalty amount<input className="admin-input" {...form.register("cancellationAmountMajor")} /></label>
          <label className="admin-field-label">No-show penalty
            <select className="admin-input" {...form.register("noShowPenaltyType")}>
              <option value="none">None configured</option>
              <option value="percent">Percentage</option>
              <option value="first_night">First night</option>
              <option value="fixed_amount">Fixed amount</option>
              <option value="full_stay">Full stay</option>
            </select>
          </label>
          <label className="admin-field-label">Cutoff time (HH:MM, leave blank if unconfigured)
            <input className="admin-input" {...form.register("cutoffTime")} />
          </label>
          <label className="admin-field-label">Guest-facing policy summary
            <textarea className="admin-input" rows={2} {...form.register("guestSummary")} />
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...form.register("payAtProperty")} /> Pay at Property</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...form.register("bankTransfer")} /> Bank Transfer</label>
          <label className="admin-field-label">Prepayment
            <select className="admin-input" {...form.register("prepayment")}>
              <option value="none">No prepayment required</option>
              <option value="percent_deposit">Percentage deposit</option>
              <option value="fixed_deposit">Fixed deposit</option>
              <option value="full">Full prepayment</option>
            </select>
          </label>
          <label className="admin-field-label">Deposit percent<input className="admin-input" {...form.register("depositPercent")} /></label>
          <label className="admin-field-label">Fixed deposit amount<input className="admin-input" {...form.register("depositAmountMajor")} /></label>
          <label className="admin-field-label">Deposit due days before arrival<input className="admin-input" {...form.register("depositDueDays")} /></label>
          <label className="admin-field-label">Payment instructions summary<textarea className="admin-input" rows={2} {...form.register("paymentInstructions")} /></label>
        </section>
      ) : null}

      {step === 6 ? (
        <section className="admin-ops-card p-4 md:p-5 space-y-3" data-testid="rate-step-rules">
          <h2 className="admin-form-section-title">Booking Rules</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="admin-field-label">Minimum nights<input className="admin-input" {...form.register("minNights")} /></label>
            <label className="admin-field-label">Maximum nights<input className="admin-input" {...form.register("maxNights")} /></label>
            <label className="admin-field-label">Minimum advance booking days<input className="admin-input" {...form.register("minAdvanceDays")} /></label>
            <label className="admin-field-label">Maximum advance booking days<input className="admin-input" {...form.register("maxAdvanceDays")} /></label>
            <label className="admin-field-label">Sale start<input className="admin-input" type="date" {...form.register("saleStartDate")} /></label>
            <label className="admin-field-label">Sale end<input className="admin-input" type="date" {...form.register("saleEndDate")} /></label>
            <label className="admin-field-label">Stay start<input className="admin-input" type="date" {...form.register("stayStartDate")} /></label>
            <label className="admin-field-label">Stay end<input className="admin-input" type="date" {...form.register("stayEndDate")} /></label>
          </div>
          <fieldset>
            <legend className="admin-field-label">Eligible arrival weekdays</legend>
            <div className="flex flex-wrap gap-2">
              {WEEKDAY_LABELS.map((label, day) => (
                <label key={label} className="text-sm flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={values.arrivalWeekdays.includes(day)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...values.arrivalWeekdays, day]
                        : values.arrivalWeekdays.filter((item) => item !== day);
                      form.setValue("arrivalWeekdays", next);
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="admin-field-label">Eligible departure weekdays</legend>
            <div className="flex flex-wrap gap-2">
              {WEEKDAY_LABELS.map((label, day) => (
                <label key={label} className="text-sm flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={values.departureWeekdays.includes(day)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...values.departureWeekdays, day]
                        : values.departureWeekdays.filter((item) => item !== day);
                      form.setValue("departureWeekdays", next);
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </section>
      ) : null}

      {step === 7 ? (
        <section className="admin-ops-card p-4 md:p-5 space-y-2" data-testid="rate-step-review">
          <h2 className="admin-form-section-title">Review and Save</h2>
          <p><strong>Name:</strong> {values.publicName} ({values.code})</p>
          <p><strong>Internal name:</strong> {values.internalName || values.publicName}</p>
          <p><strong>Rooms:</strong> {rooms.filter((room) => values.applicableRoomTypeIds.includes(room.id)).map((room) => room.name).join(", ") || "None selected"}{values.appliesToEntireVilla ? " · entire villa" : ""}</p>
          <p><strong>Parent:</strong> {parents.find((plan) => plan.id === values.parentRatePlanId)?.publicName || "None"}</p>
          <p><strong>Pricing:</strong> {values.pricingMode} {values.adjustmentDirection || ""} {values.adjustmentPercent || values.adjustmentAmountMajor} · {values.currency}</p>
          <p><strong>Example nightly prices:</strong> {preview || "Refresh the server preview on the Pricing step to calculate example amounts."}</p>
          <p><strong>Meals:</strong> {values.mealDisplayName || values.mealArrangement}</p>
          <p><strong>Cancellation:</strong> {values.cancellationType}{values.guestSummary ? ` · ${values.guestSummary}` : ""}</p>
          <p><strong>Payment:</strong> {values.prepayment} · {[values.payAtProperty ? "Pay at Property" : null, values.bankTransfer ? "Bank Transfer" : null].filter(Boolean).join(", ") || "No methods selected"}</p>
          <p><strong>Restrictions:</strong> min {values.minNights || "—"} · max {values.maxNights || "—"} · advance {values.minAdvanceDays || "—"}</p>
          <p><strong>Configuration readiness:</strong> {issues.length ? issues.join(" ") : "Draft values are saved. Activation still requires complete commercial rules. Public sales remain disabled."}</p>
          <div className="flex flex-wrap gap-2">
            {STEPS.slice(0, 6).map((label, index) => (
              <button key={label} type="button" className="admin-secondary-button" onClick={() => setStep(index + 1)}>
                Edit {label}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <div className="rate-wizard-footer">
        <AdminButton variant="secondary" disabled={step <= 1} onClick={() => setStep((current) => Math.max(1, current - 1))}>Previous</AdminButton>
        <AdminButton variant="secondary" loading={busy === "draft"} onClick={() => void saveDraft()}>Save Draft</AdminButton>
        {step < 7 ? (
          <AdminButton loading={busy === "continue"} onClick={() => void saveAndContinue()}>Save and Continue</AdminButton>
        ) : (
          <AdminButton loading={busy === "save"} onClick={() => void saveConfiguration()}>Save Configuration</AdminButton>
        )}
        <Link href="/admin/rates/preview" className="admin-secondary-button">Preview Prices</Link>
      </div>
    </div>
  );
}
