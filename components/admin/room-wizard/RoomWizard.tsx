"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch, type Path, type Resolver, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AlertTriangle, CheckCircle2, Circle, Plus, Search, Trash2 } from "lucide-react";
import { Spinner } from "@/components/ui/Spinner";
import { amenityMatchesSearch } from "@/lib/admin/amenity-search";
import { AMENITY_CATALOG, AMENITY_CATEGORIES } from "@/lib/admin/amenities-catalog";
import { RoomPhotoManager } from "@/components/admin/room-wizard/RoomPhotoManager";
import { ReviewAndPublishStep } from "@/components/admin/room-wizard/ReviewAndPublishStep";
import { BED_TYPE_LABELS, buildSleepingArrangementSummary } from "@/lib/domain/room-configuration/beds";
import { resolveBathroomCount, resolveBedroomCount } from "@/lib/domain/room-configuration/counts";
import { evaluatePublicationEligibilityReport } from "@/lib/domain/room-configuration/publication";
import {
  createWizardDraft,
  loadWizard,
  publishWizardRoom,
  saveWizardDraft,
  WizardRequestError,
} from "@/lib/admin/room-wizard-client";
import type { WizardSaveResult } from "@/lib/services/room-wizard-persistence";
import { generateRoomNumbers } from "@/lib/inventory/room-number-batch";
import {
  ACCOMMODATION_TYPES,
  ROOM_VIEW_OPTIONS,
  WIZARD_STEP_COUNT,
  bedTypeSchema,
  roomWizardSchema,
  slugFromName,
  type RoomWizardFormValues,
} from "@/lib/validation/room-wizard";

export interface RoomWizardProps {
  mode: "create" | "edit";
  roomId?: string;
  initialValues?: RoomWizardFormValues;
  lifecycleStatus?: string;
  lastSavedAt?: string;
}

type FormApi = UseFormReturn<RoomWizardFormValues>;
type BedroomRow = RoomWizardFormValues["bedConfiguration"]["bedrooms"][number];
type BedEntry = BedroomRow["beds"][number];
type BathroomRow = RoomWizardFormValues["bathroomConfigurations"][number];
type PhysicalRow = RoomWizardFormValues["physicalRooms"][number];
type BedType = z.infer<typeof bedTypeSchema>;
type BusyState = "draft" | "continue" | "publish" | null;

const STEPS = [
  "Room Details",
  "Beds & Occupancy",
  "Bathrooms",
  "Facilities & Amenities",
  "Photos",
  "Physical Rooms",
  "Pricing & Policies",
  "Review & Publish",
];

const BATHROOM_FLAGS = [
  ["toilet", "Toilet"],
  ["shower", "Shower"],
  ["bathtub", "Bathtub"],
  ["hotWater", "Hot water"],
  ["towels", "Towels"],
  ["toiletPaper", "Toilet paper"],
  ["toiletries", "Toiletries"],
  ["hairdryer", "Hairdryer"],
  ["bidet", "Bidet"],
  ["slippers", "Slippers"],
  ["bathrobe", "Bathrobe"],
  ["additionalToilet", "Additional toilet"],
] as const satisfies readonly [keyof BathroomRow, string][];

/** Per-step validation used by "Save and Continue". */
const STEP_VALIDATORS: Record<number, z.ZodType> = {
  1: roomWizardSchema.pick({ name: true, slug: true }),
  2: roomWizardSchema
    .pick({ bedrooms: true, maxGuests: true, bedConfiguration: true })
    .superRefine((value, ctx) => {
      if (value.bedConfiguration.bedrooms.length < 1) {
        ctx.addIssue({ code: "custom", path: ["bedConfiguration", "bedrooms"], message: "Add at least one bedroom" });
      }
    }),
  3: roomWizardSchema.pick({ bathroomConfigurations: true }).superRefine((value, ctx) => {
    if (value.bathroomConfigurations.length < 1) {
      ctx.addIssue({ code: "custom", path: ["bathroomConfigurations"], message: "Add at least one bathroom" });
    }
  }),
  6: roomWizardSchema.pick({ physicalRooms: true }),
  7: roomWizardSchema.pick({ pricePerNight: true, currency: true }).extend({
    pricePerNight: z.number({ error: "Enter a nightly rate" }).positive("Nightly rate must be greater than 0"),
  }),
};

export function createEmptyRoomWizardValues(): RoomWizardFormValues {
  return {
    category: "",
    roomType: "",
    name: "",
    internalName: "",
    slug: "",
    sizeUnit: "sqm",
    bedrooms: 0,
    bathrooms: 0,
    livingRooms: 0,
    roomViews: [],
    smokingPolicy: "non_smoking",
    shortDescription: "",
    description: "",
    maxGuests: 2,
    bedConfiguration: {
      bedrooms: [],
      alternativeConfigurations: [],
      livingRoom: { enabled: false, beds: [] },
      extraBedAvailable: false,
      babyCotAvailable: false,
    },
    bathroomConfigurations: [],
    amenities: [],
    amenityIds: [],
    images: [],
    media: [],
    physicalRooms: [],
    currency: "USD",
    wizardStep: 1,
  };
}

function newBathroom(): BathroomRow {
  return {
    name: "",
    bathroomType: "private",
    ensuite: true,
    accessibleShower: false,
    grabRails: false,
    toilet: false,
    shower: false,
    bathtub: false,
    hotWater: false,
    towels: false,
    toiletPaper: false,
    toiletries: false,
    hairdryer: false,
    bidet: false,
    slippers: false,
    bathrobe: false,
    additionalToilet: false,
    customFacilities: [],
  };
}

function toNumber(value: unknown): number | undefined {
  if (value === "" || value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

const numberField = { setValueAs: toNumber };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

const pad = (n: number) => String(n).padStart(2, "0");

export default function RoomWizard({ mode, roomId: roomIdProp, initialValues, lifecycleStatus = "draft", lastSavedAt: lastSavedAtProp }: RoomWizardProps) {
  const router = useRouter();
  const [roomId, setRoomId] = useState<string | undefined>(roomIdProp);
  const [lifecycle, setLifecycle] = useState(lifecycleStatus);
  const [version, setVersion] = useState<number | undefined>(initialValues?.version);
  const [lastSavedAt, setLastSavedAt] = useState<string | undefined>(lastSavedAtProp);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [staleConflict, setStaleConflict] = useState(false);
  const [returnToReview, setReturnToReview] = useState(false);
  const [busy, setBusy] = useState<BusyState>(null);
  const [slugTouched, setSlugTouched] = useState(Boolean(initialValues?.slug));
  // Edit mode without initialValues hydrates from the server before the form renders.
  const [hydrating, setHydrating] = useState(mode === "edit" && !initialValues && Boolean(roomIdProp));

  // Schema defaults make input and output types differ; the output type is what we store.
  const form = useForm<RoomWizardFormValues>({
    resolver: zodResolver(roomWizardSchema) as unknown as Resolver<RoomWizardFormValues>,
    defaultValues: { ...createEmptyRoomWizardValues(), ...initialValues },
    mode: "onTouched",
  });
  const { control, getValues, setValue, setError, clearErrors, reset } = form;

  const values = useWatch({ control }) as RoomWizardFormValues;
  const nameValue = useWatch({ control, name: "name" });
  const step = Math.min(Math.max(values?.wizardStep ?? 1, 1), WIZARD_STEP_COUNT);

  // Slug follows the name on create only, until the user edits the slug manually.
  useEffect(() => {
    if (mode !== "create" || roomId || slugTouched) return;
    setValue("slug", slugFromName(nameValue ?? ""), { shouldDirty: true });
  }, [mode, roomId, slugTouched, nameValue, setValue]);

  useEffect(() => {
    if (!hydrating || !roomIdProp) return;
    let cancelled = false;
    loadWizard(roomIdProp)
      .then((data) => {
        if (cancelled) return;
        reset({ ...createEmptyRoomWizardValues(), ...data.merged, version: data.version });
        setVersion(data.version);
        setLifecycle(data.lifecycleStatus);
        setLastSavedAt(data.lastSavedAt);
        setSlugTouched(true);
      })
      .catch((error: unknown) => {
        if (!cancelled) setSaveError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setHydrating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrating, roomIdProp, reset]);

  if (hydrating) {
    return (
      <div className="admin-loading">
        <Spinner size="lg" />
      </div>
    );
  }

  const eligibility = evaluatePublicationEligibilityReport(values);
  const publishable = eligibility.canPublish;
  const publishBlockReason = eligibility.blockingIssues.map((issue) => issue.message).join(" ");
  const physicalCount = values?.physicalRooms?.length ?? 0;
  const isBusy = busy !== null;
  const isLast = step === WIZARD_STEP_COUNT;
  const hasPublishedSnapshot = lifecycle === "published";
  const summaryState =
    !roomId && !lastSavedAt
      ? "New unsaved draft"
      : lifecycle === "published" && lastSavedAt
        ? "Published · saved"
        : lifecycle === "published"
          ? "Published room"
          : lastSavedAt
            ? "Saved draft"
            : "Draft in progress";
  const inventorySummary =
    physicalCount === 0 && hasPublishedSnapshot
      ? "Legacy listing — map physical units before inventory activation"
      : String(physicalCount);

  const buildPayload = (override?: Partial<RoomWizardFormValues>): RoomWizardFormValues => ({
    ...getValues(),
    ...override,
  });

  const applyResult = (result: WizardSaveResult) => {
    if (!roomId) {
      router.replace(`/admin/rooms/${result.roomId}/edit`);
    }
    setRoomId(result.roomId);
    setVersion(result.version);
    setLastSavedAt(result.lastSavedAt);
    setLifecycle(result.lifecycleStatus);
  };

  const persistDraft = async (override?: Partial<RoomWizardFormValues>): Promise<boolean> => {
    const payload = buildPayload(override);
    try {
      const result = roomId
        ? await saveWizardDraft(roomId, payload, version)
        : await createWizardDraft(payload);
      applyResult(result);
      return true;
    } catch (error) {
      if (error instanceof WizardRequestError && error.code === "STALE_VERSION") {
        setStaleConflict(true);
        setSaveError("This room was updated in another session. Reload the latest version before saving again. Your unsaved edits are still on this screen.");
        return false;
      }
      setSaveError(errorMessage(error));
      return false;
    }
  };

  const validateStep = (index: number): boolean => {
    clearErrors();
    const validator = STEP_VALIDATORS[index];
    if (!validator) return true;
    const result = validator.safeParse(getValues());
    if (result.success) return true;
    for (const issue of result.error.issues) {
      setError(issue.path.join(".") as Path<RoomWizardFormValues>, { type: "validate", message: issue.message });
    }
    setSaveError("Please fix the highlighted fields before continuing.");
    return false;
  };

  const goToStep = (target: number) => {
    setSaveError(null);
    if (step === WIZARD_STEP_COUNT && target !== WIZARD_STEP_COUNT) setReturnToReview(true);
    if (target === WIZARD_STEP_COUNT) setReturnToReview(false);
    setValue("wizardStep", target, { shouldDirty: true });
  };

  const reloadLatest = async () => {
    if (!roomId) return;
    const data = await loadWizard(roomId);
    reset({ ...createEmptyRoomWizardValues(), ...data.merged, version: data.version });
    setVersion(data.version);
    setLifecycle(data.lifecycleStatus);
    setLastSavedAt(data.lastSavedAt);
    setStaleConflict(false);
    setSaveError(null);
  };

  const handleSaveDraft = async () => {
    setBusy("draft");
    setSaveError(null);
    await persistDraft();
    setBusy(null);
  };

  const handleContinue = async () => {
    if (!validateStep(step)) return;
    const next = Math.min(step + 1, WIZARD_STEP_COUNT);
    setBusy("continue");
    setSaveError(null);
    const saved = await persistDraft({ wizardStep: next });
    setBusy(null);
    if (saved) setValue("wizardStep", next);
  };

  const handlePublish = async () => {
    if (!publishable) {
      setSaveError(publishBlockReason || "Complete the checklist items before publishing.");
      return;
    }
    setBusy("publish");
    setSaveError(null);
    try {
      const payload = buildPayload({ wizardStep: WIZARD_STEP_COUNT });
      let targetId = roomId;
      let targetVersion = version;
      if (!targetId) {
        const created = await createWizardDraft(payload);
        targetId = created.roomId;
        targetVersion = created.version;
        setRoomId(targetId);
      }
      await publishWizardRoom(targetId, payload, targetVersion);
      router.push("/admin/rooms");
    } catch (error) {
      setSaveError(errorMessage(error));
      setBusy(null);
    }
  };

  const stepContent: Record<number, ReactNode> = {
    1: <DetailsStep form={form} onSlugEdited={() => setSlugTouched(true)} />,
    2: <BedsStep form={form} values={values} />,
    3: <BathroomsStep form={form} />,
    4: <AmenitiesStep form={form} />,
    5: <PhotosStep form={form} />,
    6: <PhysicalRoomsStep form={form} />,
    7: <PricingStep form={form} />,
    8: (
      <ReviewAndPublishStep
        values={values}
        roomId={roomId}
        onEditStep={(target) => goToStep(target)}
      />
    ),
  };

  const bedroomCount = resolveBedroomCount(values);
  const bathroomCount = resolveBathroomCount(values);

  const summaryRows: [string, string][] = [
    ["Nightly rate", typeof values?.pricePerNight === "number" ? `${values.currency} ${values.pricePerNight.toLocaleString()}` : "Not set"],
    ["Capacity", `${values?.maxGuests ?? 0} guests · ${bedroomCount} bed · ${bathroomCount} bath`],
    ["Photos", String(values?.images?.length ?? 0)],
    ["Facilities", String(values?.amenityIds?.length ?? 0)],
    ["Physical rooms", inventorySummary],
  ];

  return (
    <div className="room-wizard-shell">
      <div className="room-wizard-grid">
        <aside className="admin-ops-card room-wizard-steps p-3" aria-label="Wizard steps">
          <p className="room-wizard-kicker">Progress</p>
          <ol className="room-wizard-step-list">
            {STEPS.map((label, index) => {
              const number = index + 1;
              const done = number < step;
              const active = number === step;
              const classes = [
                "room-wizard-step-btn",
                active ? "is-active" : "",
                done ? "is-done" : "",
              ].join(" ");
              return (
                <li key={label}>
                  <button
                    type="button"
                    onClick={() => goToStep(number)}
                    className={classes}
                    aria-current={active ? "step" : undefined}
                  >
                    <span className="room-wizard-step-num" aria-hidden>
                      {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : number}
                    </span>
                    <span>{label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>

        <main className="room-wizard-main">
          <section className="admin-ops-card p-4 md:p-6 space-y-5">
            <header className="space-y-1">
              <p className="room-wizard-kicker">Step {pad(step)} of {pad(WIZARD_STEP_COUNT)}</p>
              <h2 className="room-wizard-title">{STEPS[step - 1]}</h2>
              <p className="room-wizard-hint" aria-live="polite">
                {lastSavedAt ? `Last saved ${new Date(lastSavedAt).toLocaleString()}` : "Not saved yet"}
              </p>
            </header>

            {physicalCount > 1 && (
              <div role="status" className="room-wizard-banner is-warning">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {physicalCount} physical rooms listed. Multi-unit publishing requires inventory v2 to be enabled;
                  otherwise publish will be rejected.
                </span>
              </div>
            )}

            {returnToReview && step !== WIZARD_STEP_COUNT && (
              <div role="status" className="room-wizard-banner">
                <span>You left review to fix a requirement. Draft values are preserved.</span>
                <button type="button" className="room-wizard-link ml-auto" onClick={() => goToStep(WIZARD_STEP_COUNT)}>
                  Return to review
                </button>
              </div>
            )}

            {saveError && (
              <div role="alert" className="room-wizard-banner is-error">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{saveError}</span>
                {staleConflict && (
                  <button type="button" className="room-wizard-link ml-auto" onClick={() => void reloadLatest()}>
                    Reload latest version
                  </button>
                )}
              </div>
            )}

            {stepContent[step]}
          </section>
        </main>

        <aside className="room-wizard-summary admin-ops-card p-4 space-y-3">
          <p className="room-wizard-kicker">Listing summary</p>
          <div className="room-wizard-summary-name">{values?.name || "Untitled room"}</div>
          <p className="room-wizard-hint">{values?.slug ? `/${values.slug}` : "No URL slug yet"}</p>
          <span className="room-wizard-badge">{summaryState}</span>
          {summaryRows.map(([label, value]) => (
            <p key={label} className="room-wizard-dl">
              <span>{label}</span>
              <strong>{value}</strong>
            </p>
          ))}
        </aside>
      </div>

      <footer className="admin-ops-card room-wizard-footer">
        <button
          type="button"
          className="admin-secondary-button room-wizard-footer-prev"
          disabled={step === 1 || isBusy}
          onClick={() => goToStep(step - 1)}
        >
          Previous
        </button>
        <button type="button" className="admin-secondary-button room-wizard-footer-save" disabled={isBusy} onClick={handleSaveDraft}>
          {busy === "draft" ? "Saving…" : "Save Draft"}
        </button>
        {roomId && (
          <Link href={`/admin/rooms/${roomId}/preview`} className="admin-secondary-button room-wizard-footer-preview" target="_blank">
            Preview as Guest
          </Link>
        )}
        {isLast ? (
          <button
            type="button"
            className="admin-primary-button room-wizard-footer-continue"
            disabled={isBusy || !publishable}
            onClick={handlePublish}
            title={publishable ? undefined : publishBlockReason || "Resolve publication blockers"}
          >
            {busy === "publish" ? "Publishing…" : hasPublishedSnapshot ? "Publish Changes" : "Publish Room"}
          </button>
        ) : (
          <button type="button" className="admin-primary-button room-wizard-footer-continue" disabled={isBusy} onClick={handleContinue}>
            {busy === "continue" ? "Saving…" : "Save and Continue"}
          </button>
        )}
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Shared field wrapper
 * ------------------------------------------------------------------------- */

function Field({
  label,
  hint,
  error,
  full,
  group,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  full?: boolean;
  group?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`room-wizard-field ${full ? "is-full" : ""}`}>
      {group ? (
        <>
          <p className="admin-field-label">{label}</p>
          {children}
        </>
      ) : (
        <label className="admin-field-label">
          {label}
          {children}
        </label>
      )}
      {error ? <p className="room-wizard-error">{error}</p> : hint ? <p className="room-wizard-hint">{hint}</p> : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Step 01 — Room details
 * ------------------------------------------------------------------------- */

function RoomViewsField({ form }: { form: FormApi }) {
  const { setValue, control } = form;
  const selected = useWatch({ control, name: "roomViews" }) ?? [];
  const toggle = (view: string) => {
    const next = selected.includes(view) ? selected.filter((v) => v !== view) : [...selected, view];
    setValue("roomViews", next, { shouldDirty: true });
  };
  return (
    <div className="room-wizard-check-grid">
      {ROOM_VIEW_OPTIONS.map((view) => (
        <label key={view} className="room-wizard-check">
          <input type="checkbox" checked={selected.includes(view)} onChange={() => toggle(view)} />
          {view}
        </label>
      ))}
    </div>
  );
}

function DetailsStep({ form, onSlugEdited }: { form: FormApi; onSlugEdited: () => void }) {
  const { register, formState: { errors }, control } = form;
  const shortDescription = useWatch({ control, name: "shortDescription" }) ?? "";

  return (
    <div className="room-wizard-fields">
      <Field label="Public room name" error={errors.name?.message} full>
        <input className="admin-input" placeholder="e.g. River Suite" {...register("name")} />
      </Field>
      <Field label="Internal name" hint="Only visible to staff">
        <input className="admin-input" {...register("internalName")} />
      </Field>
      <Field label="URL slug" error={errors.slug?.message} hint="Generated from the name until edited">
        <input className="admin-input" {...register("slug", { onChange: onSlugEdited })} />
      </Field>
      <Field
        label="Accommodation type"
        hint="Operational classification (e.g. Double Room, Villa). Does not create a separate inventory pool."
      >
        <select className="admin-input" {...register("roomType")}>
          <option value="">Select accommodation type</option>
          {ACCOMMODATION_TYPES.map((type) => (
            <option key={type} value={type}>{type}</option>
          ))}
        </select>
      </Field>
      <Field label="Marketing category" hint="How guests browse listings, e.g. Standard or Premium">
        <input className="admin-input" {...register("category")} />
      </Field>
      <Field label="Room views" full group>
        <RoomViewsField form={form} />
      </Field>
      <Field label="Smoking policy">
        <select className="admin-input" {...register("smokingPolicy")}>
          <option value="non_smoking">Non-smoking</option>
          <option value="smoking">Smoking allowed</option>
          <option value="unknown">Not specified</option>
        </select>
      </Field>
      <Field label="Size" group>
        <div className="room-wizard-inline">
          <input type="number" step="any" min={0} className="admin-input" {...register("sizeValue", numberField)} />
          <select className="admin-input room-wizard-unit" {...register("sizeUnit")}>
            <option value="sqm">sqm</option>
            <option value="sqft">sqft</option>
          </select>
        </div>
      </Field>
      <Field label="Living rooms">
        <input type="number" min={0} className="admin-input" {...register("livingRooms", numberField)} />
      </Field>
      <Field label="Short description" full error={errors.shortDescription?.message} hint={`${shortDescription.length}/280 characters`}>
        <textarea rows={2} maxLength={280} className="admin-input" {...register("shortDescription")} />
      </Field>
      <Field label="Full description" full hint="Shown on the room page. Minimum 20 characters to publish.">
        <textarea rows={6} className="admin-input" {...register("description")} />
      </Field>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Step 02 — Beds & occupancy
 * ------------------------------------------------------------------------- */

function BedsStep({ form, values }: { form: FormApi; values: RoomWizardFormValues }) {
  const { register, setValue, control, formState: { errors } } = form;
  const bedrooms = useWatch({ control, name: "bedConfiguration.bedrooms" }) ?? [];
  const alternatives = useWatch({ control, name: "bedConfiguration.alternativeConfigurations" }) ?? [];
  const sleepingSummary = buildSleepingArrangementSummary(values);
  // The bedroom count is derived from the bedroom rows, so both are written together.
  const writeBedrooms = (next: BedroomRow[]) => {
    setValue("bedConfiguration.bedrooms", next, { shouldDirty: true });
    setValue("bedrooms", next.length, { shouldDirty: true });
  };
  const patchBedroom = (index: number, update: (room: BedroomRow) => BedroomRow) =>
    writeBedrooms(bedrooms.map((room, i) => (i === index ? update(room) : room)));
  const patchBed = (roomIndex: number, bedIndex: number, update: Partial<BedEntry>) =>
    patchBedroom(roomIndex, (room) => ({
      ...room,
      beds: room.beds.map((bed, i) => (i === bedIndex ? { ...bed, ...update } : bed)),
    }));

  return (
    <div className="space-y-6">
      <div className="room-wizard-fields">
        <Field label="Max guests" error={errors.maxGuests?.message}>
          <input type="number" min={1} className="admin-input" {...register("maxGuests", numberField)} />
        </Field>
        <Field label="Max adults">
          <input type="number" min={1} className="admin-input" {...register("maxAdults", numberField)} />
        </Field>
        <Field label="Max children">
          <input type="number" min={0} className="admin-input" {...register("maxChildren", numberField)} />
        </Field>
        <Field label="Max infants">
          <input type="number" min={0} className="admin-input" {...register("maxInfants", numberField)} />
        </Field>
      </div>

      <div className="space-y-3">
        <div className="room-wizard-section-head">
          <h3 className="room-wizard-subtitle">
            Bedrooms <span className="room-wizard-count">{bedrooms.length}</span>
          </h3>
          <button
            type="button"
            className="admin-secondary-button"
            onClick={() => writeBedrooms([...bedrooms, { name: "", beds: [{ type: "double", quantity: 1 }] }])}
          >
            <Plus className="h-4 w-4" /> Add bedroom
          </button>
        </div>
        {errors.bedConfiguration?.bedrooms?.message && (
          <p className="room-wizard-error">{errors.bedConfiguration.bedrooms.message}</p>
        )}
        {bedrooms.length === 0 && (
          <p className="room-wizard-empty">No bedrooms yet. Add each bedroom and the beds sleeping in it.</p>
        )}

        {bedrooms.map((room, roomIndex) => (
          <div key={roomIndex} className="room-wizard-card">
            <div className="room-wizard-card-head">
              <input
                className="admin-input"
                placeholder={`Bedroom ${roomIndex + 1} name (optional)`}
                value={room.name ?? ""}
                onChange={(e) => patchBedroom(roomIndex, (r) => ({ ...r, name: e.target.value }))}
              />
              <button
                type="button"
                className="room-wizard-link text-xs"
                onClick={() => writeBedrooms([...bedrooms, { ...room, name: `${room.name || `Bedroom ${roomIndex + 1}`} copy` }])}
              >
                Duplicate
              </button>
              <button
                type="button"
                aria-label={`Remove bedroom ${roomIndex + 1}`}
                className="room-wizard-icon-btn"
                onClick={() => writeBedrooms(bedrooms.filter((_, i) => i !== roomIndex))}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            {room.beds.map((bed, bedIndex) => (
              <div key={bedIndex} className="room-wizard-bed-row">
                <select
                  className="admin-input"
                  value={bed.type}
                  onChange={(e) => patchBed(roomIndex, bedIndex, { type: e.target.value as BedType })}
                >
                  {bedTypeSchema.options.map((type) => (
                    <option key={type} value={type}>{BED_TYPE_LABELS[type]}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  aria-label="Quantity"
                  className="admin-input room-wizard-qty"
                  value={bed.quantity}
                  onChange={(e) => patchBed(roomIndex, bedIndex, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                />
                <button
                  type="button"
                  aria-label="Remove bed"
                  className="room-wizard-icon-btn"
                  disabled={room.beds.length <= 1}
                  onClick={() =>
                    patchBedroom(roomIndex, (r) => ({ ...r, beds: r.beds.filter((_, i) => i !== bedIndex) }))
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}

            <button
              type="button"
              className="room-wizard-link"
              onClick={() =>
                patchBedroom(roomIndex, (r) => ({ ...r, beds: [...r.beds, { type: "single", quantity: 1 }] }))
              }
            >
              + Add bed
            </button>
          </div>
        ))}
      </div>

      <section className="room-wizard-card space-y-3">
        <h3 className="room-wizard-subtitle">Alternative sleeping arrangement</h3>
        <p className="room-wizard-hint">
          Use this when the same bedroom can be set as one double bed or two single beds. This does not add a second bedroom or increase occupancy.
        </p>
        <label className="room-wizard-check">
          <input
            type="checkbox"
            checked={alternatives.length > 0}
            onChange={(event) => {
              if (event.target.checked) {
                setValue(
                  "bedConfiguration.alternativeConfigurations",
                  [{ name: "Twin setup", beds: [{ type: "single", quantity: 2 }] }],
                  { shouldDirty: true }
                );
              } else {
                setValue("bedConfiguration.alternativeConfigurations", [], { shouldDirty: true });
              }
            }}
          />
          This room can be arranged as one double bed or two single beds
        </label>
        {alternatives.length > 0 && (
          <p className="text-sm">Alternative: two single beds in the same bedroom. Occupancy stays {values.maxGuests} guests.</p>
        )}
      </section>

      {sleepingSummary.length > 0 && (
        <section className="room-wizard-card space-y-2">
          <h3 className="room-wizard-subtitle">Sleeping arrangement summary</h3>
          {sleepingSummary.map((line) => (
            <pre key={line} className="room-wizard-review-pre whitespace-pre-wrap text-sm">{line}</pre>
          ))}
        </section>
      )}

      <div className="space-y-3">
        <h3 className="room-wizard-subtitle">Extra beds and cots</h3>
        <div className="room-wizard-check-grid">
          <label className="room-wizard-check">
            <input type="checkbox" {...register("bedConfiguration.extraBedAvailable")} />
            Extra bed available
          </label>
          <label className="room-wizard-check">
            <input type="checkbox" {...register("bedConfiguration.babyCotAvailable")} />
            Baby cot available
          </label>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Step 03 — Bathrooms
 * ------------------------------------------------------------------------- */

function BathroomsStep({ form }: { form: FormApi }) {
  const { setValue, control, formState: { errors } } = form;
  const bathrooms = useWatch({ control, name: "bathroomConfigurations" }) ?? [];

  const write = (next: BathroomRow[]) => {
    setValue("bathroomConfigurations", next, { shouldDirty: true });
    setValue("bathrooms", next.length, { shouldDirty: true });
  };
  const patch = (index: number, update: Partial<BathroomRow>) =>
    write(bathrooms.map((row, i) => (i === index ? { ...row, ...update } : row)));

  return (
    <div className="space-y-4">
      <div className="room-wizard-section-head">
        <h3 className="room-wizard-subtitle">
          Bathrooms <span className="room-wizard-count">{bathrooms.length}</span>
        </h3>
        <button type="button" className="admin-secondary-button" onClick={() => write([...bathrooms, newBathroom()])}>
          <Plus className="h-4 w-4" /> Add bathroom
        </button>
      </div>
      {errors.bathroomConfigurations?.message && (
        <p className="room-wizard-error">{errors.bathroomConfigurations.message}</p>
      )}
      {bathrooms.length === 0 && (
        <p className="room-wizard-empty">No bathrooms yet. Add the bathroom that serves this room.</p>
      )}

      {bathrooms.map((row, index) => (
        <div key={index} className="room-wizard-card">
          <div className="room-wizard-card-head">
            <div className="room-wizard-inline">
              <span className="room-wizard-card-title">Bathroom {index + 1}</span>
              <select
                className="admin-input room-wizard-select"
                value={row.bathroomType}
                onChange={(e) => patch(index, { bathroomType: e.target.value as BathroomRow["bathroomType"] })}
              >
                <option value="private">Private</option>
                <option value="ensuite">En suite</option>
                <option value="shared">Shared</option>
              </select>
            </div>
            <button
              type="button"
              aria-label={`Remove bathroom ${index + 1}`}
              className="room-wizard-icon-btn"
              onClick={() => write(bathrooms.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <div className="room-wizard-check-grid">
            {BATHROOM_FLAGS.map(([key, label]) => (
              <label key={key} className="room-wizard-check">
                <input
                  type="checkbox"
                  checked={Boolean(row[key])}
                  onChange={(e) => patch(index, { [key]: e.target.checked } as Partial<BathroomRow>)}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Step 04 — Facilities & amenities (AMENITY_CATALOG with search/filter)
 * ------------------------------------------------------------------------- */

function AmenitiesStep({ form }: { form: FormApi }) {
  const { setValue, control } = form;
  const selectedIds = useWatch({ control, name: "amenityIds" }) ?? [];
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [selectedOnly, setSelectedOnly] = useState(false);

  const visible = AMENITY_CATALOG.filter(
    (item) =>
      (!selectedOnly || selectedIds.includes(item.id)) &&
      (category === "All" || item.category === category) &&
      amenityMatchesSearch(query, { id: item.id, label: item.label, category: item.category })
  );

  const toggle = (id: string) => {
    const nextIds = selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id];
    setValue("amenityIds", nextIds, { shouldDirty: true });
    setValue(
      "amenities",
      AMENITY_CATALOG.filter((item) => nextIds.includes(item.id)).map((item) => item.label),
      { shouldDirty: true }
    );
  };

  return (
    <div className="space-y-4">
      <div className="room-wizard-toolbar">
        <div className="room-wizard-search">
          <Search className="h-4 w-4" />
          <input className="admin-input" placeholder="Search facilities" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="admin-input room-wizard-select" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="All">All categories</option>
          {AMENITY_CATEGORIES.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <label className="room-wizard-check whitespace-nowrap">
          <input type="checkbox" checked={selectedOnly} onChange={(e) => setSelectedOnly(e.target.checked)} />
          Selected only
        </label>
      </div>

      <p className="room-wizard-hint">{selectedIds.length} selected · {visible.length} shown</p>

      {visible.length === 0 ? (
        <p className="room-wizard-empty">No facilities match your search.</p>
      ) : (
        <div className="room-wizard-amenity-grid">
          {visible.map((item) => {
            const on = selectedIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(item.id)}
                className={`room-wizard-amenity ${on ? "is-on" : ""}`}
              >
                {on ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <Circle className="h-4 w-4 shrink-0" />}
                <span className="text-left">
                  <span className="block text-sm font-medium">{item.label}</span>
                  <span className="block text-xs opacity-70">{item.category}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Step 05 — Photos (reuses ImageUploader; cover = first image)
 * ------------------------------------------------------------------------- */

function PhotosStep({ form }: { form: FormApi }) {
  const { setValue, control } = form;
  const images = useWatch({ control, name: "images" }) ?? [];
  const media = useWatch({ control, name: "media" }) ?? [];
  const name = useWatch({ control, name: "name" });
  const fixtureMediaEnabled =
    process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_E2E_MEDIA_FIXTURES === "1";

  return (
    <RoomPhotoManager
      images={images}
      media={media}
      roomName={name}
      fixtureMediaEnabled={fixtureMediaEnabled}
      fixtureMediaUrls={[
        "/villa/villa-bedroom-canopy.jpg",
        "/villa/villa-bedroom-desk.jpg",
        "/villa/villa-balcony-chairs-river.webp",
        "/villa/villa-riverside.webp",
      ]}
      onChange={(nextImages, nextMedia) => {
        setValue("images", nextImages, { shouldDirty: true });
        setValue("media", nextMedia, { shouldDirty: true });
      }}
    />
  );
}

/* ---------------------------------------------------------------------------
 * Step 06 — Physical rooms
 * ------------------------------------------------------------------------- */

const PHYSICAL_FIELDS: { key: keyof PhysicalRow; label: string; full?: boolean }[] = [
  { key: "roomNumber", label: "Room number" },
  { key: "internalName", label: "Internal name" },
  { key: "floor", label: "Floor" },
  { key: "section", label: "Section" },
  { key: "notes", label: "Notes", full: true },
];

function PhysicalRoomsStep({ form }: { form: FormApi }) {
  const { setValue, control, formState: { errors } } = form;
  const rows = useWatch({ control, name: "physicalRooms" }) ?? [];
  const [plannedQty, setPlannedQty] = useState(1);
  const [prefix, setPrefix] = useState("A");
  const [startNum, setStartNum] = useState(1);
  const [padWidth, setPadWidth] = useState(2);
  const [generatedPreview, setGeneratedPreview] = useState<PhysicalRow[]>([]);

  const write = (next: PhysicalRow[]) => setValue("physicalRooms", next, { shouldDirty: true });
  const patch = (index: number, update: Partial<PhysicalRow>) =>
    write(rows.map((row, i) => (i === index ? { ...row, ...update } : row)));

  const generateRows = () => {
    const numbers = generateRoomNumbers({
      quantity: plannedQty,
      prefix,
      startNumber: startNum,
      padding: padWidth,
    });
    setGeneratedPreview(
      numbers.map((roomNumber) => ({
        roomNumber,
        internalName: "",
        floor: "",
        section: "",
        notes: "",
      }))
    );
  };

  const confirmGenerated = () => {
    if (!generatedPreview.length) return;
    write([...rows, ...generatedPreview]);
    setGeneratedPreview([]);
  };

  return (
    <div className="space-y-4">
      <div className="room-wizard-section-head">
        <p className="room-wizard-hint">
          Draft physical rooms stay isolated until publish reconciliation. Inventory V2 must be enabled before
          multi-unit publish goes live.
        </p>
        <button
          type="button"
          className="admin-secondary-button"
          onClick={() => write([...rows, { roomNumber: "", internalName: "", floor: "", section: "", notes: "" }])}
        >
          <Plus className="h-4 w-4" /> Add physical room
        </button>
      </div>

      <section className="room-wizard-card space-y-3">
        <h3 className="room-wizard-subtitle">Generate room numbers</h3>
        <div className="room-wizard-fields">
          <Field label="Planned quantity">
            <input
              type="number"
              min={1}
              className="admin-input"
              value={plannedQty}
              onChange={(e) => setPlannedQty(Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
          <Field label="Prefix">
            <input className="admin-input" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
          </Field>
          <Field label="Start number">
            <input
              type="number"
              min={0}
              className="admin-input"
              value={startNum}
              onChange={(e) => setStartNum(Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Padding">
            <input
              type="number"
              min={0}
              max={6}
              className="admin-input"
              value={padWidth}
              onChange={(e) => setPadWidth(Number(e.target.value) || 0)}
            />
          </Field>
        </div>
        <button type="button" className="admin-secondary-button" onClick={generateRows}>
          Generate preview
        </button>
        {generatedPreview.length > 0 && (
          <MotionPhysicalPreview
            preview={generatedPreview}
            onChange={setGeneratedPreview}
            onConfirm={confirmGenerated}
            onDiscard={() => setGeneratedPreview([])}
          />
        )}
        <p className="room-wizard-hint">
          Manage live physical rooms under{" "}
          <Link href="/admin/rooms/units" className="room-wizard-link">
            Physical Rooms
          </Link>
          .
        </p>
      </section>

      {rows.length === 0 && <p className="room-wizard-empty">No physical rooms added.</p>}

      {rows.map((row, index) => (
        <div key={index} className="room-wizard-card">
          <div className="room-wizard-card-head">
            <span className="room-wizard-card-title">Unit {index + 1}</span>
            <button
              type="button"
              aria-label={`Remove unit ${index + 1}`}
              className="room-wizard-icon-btn"
              onClick={() => write(rows.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <div className="room-wizard-fields">
            {PHYSICAL_FIELDS.map(({ key, label, full }) => (
              <Field
                key={key}
                label={label}
                full={full}
                error={key === "roomNumber" ? errors.physicalRooms?.[index]?.roomNumber?.message : undefined}
              >
                <input
                  className="admin-input"
                  value={row[key] ?? ""}
                  onChange={(e) => patch(index, { [key]: e.target.value } as Partial<PhysicalRow>)}
                />
              </Field>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Step 07 — Pricing & policies (no default rate)
 * ------------------------------------------------------------------------- */

function PricingStep({ form }: { form: FormApi }) {
  const { register, formState: { errors }, control } = form;
  const currency = useWatch({ control, name: "currency" }) ?? "USD";

  return (
    <div className="room-wizard-fields">
      <Field label={`Base nightly rate (${currency})`} error={errors.pricePerNight?.message} hint="Required. No default rate is applied.">
        <input type="number" step="0.01" min={0} placeholder="0.00" className="admin-input" {...register("pricePerNight", numberField)} />
      </Field>
      <Field label="Currency">
        <select className="admin-input" {...register("currency")}>
          <option value="USD">USD — US dollar</option>
          <option value="LKR">LKR — Sri Lankan rupee</option>
        </select>
      </Field>
      <Field label="Minimum stay (nights)">
        <input type="number" min={1} className="admin-input" {...register("minStayNights", numberField)} />
      </Field>
      <Field label="Maximum stay (nights)">
        <input type="number" min={1} className="admin-input" {...register("maxStayNights", numberField)} />
      </Field>
      <Field label="Smoking policy" full>
        <select className="admin-input" {...register("smokingPolicy")}>
          <option value="non_smoking">Non-smoking</option>
          <option value="smoking">Smoking allowed</option>
          <option value="unknown">Not specified</option>
        </select>
      </Field>
      <p className="room-wizard-hint">
        Seasonal rates and advanced rate plans are managed outside this wizard in a later phase.
      </p>
    </div>
  );
}

function MotionPhysicalPreview({
  preview,
  onChange,
  onConfirm,
  onDiscard,
}: {
  preview: PhysicalRow[];
  onChange: (rows: PhysicalRow[]) => void;
  onConfirm: () => void;
  onDiscard: () => void;
}) {
  return <AccessCard preview={preview} onChange={onChange} onConfirm={onConfirm} onDiscard={onDiscard} />;
}

function AccessCard({
  preview,
  onChange,
  onConfirm,
  onDiscard,
}: {
  preview: PhysicalRow[];
  onChange: (rows: PhysicalRow[]) => void;
  onConfirm: () => void;
  onDiscard: () => void;
}) {
  const patch = (index: number, update: Partial<PhysicalRow>) =>
    onChange(preview.map((row, i) => (i === index ? { ...row, ...update } : row)));

  return (
    <MotionPreview className="rounded-md border border-dashed border-slate-300 p-3 space-y-2">
      <p className="text-sm font-medium">Preview ({preview.length} units) — not saved until confirmed</p>
      <div className="space-y-2">
        {preview.map((row, index) => (
          <div key={`${row.roomNumber}-${index}`} className="grid gap-2 md:grid-cols-3">
            <input className="admin-input font-mono" value={row.roomNumber} readOnly aria-label={`Generated room ${index + 1}`} />
            <input
              className="admin-input"
              placeholder="Internal name"
              value={row.internalName ?? ""}
              onChange={(event) => patch(index, { internalName: event.target.value })}
            />
            <input
              className="admin-input"
              placeholder="Floor"
              value={row.floor ?? ""}
              onChange={(event) => patch(index, { floor: event.target.value })}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="button" className="admin-primary-button" onClick={onConfirm}>
          Confirm and add
        </button>
        <button type="button" className="admin-secondary-button" onClick={onDiscard}>
          Discard preview
        </button>
      </div>
    </MotionPreview>
  );
}

function MotionPreview({ className, children }: { className: string; children: React.ReactNode }) {
  return <div className={className}>{children}</div>;
}
