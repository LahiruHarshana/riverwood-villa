import { publishRoomWizardSchema, type RoomWizardFormValues } from "@/lib/validation/room-wizard";
import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { resolveBathroomCount, resolveBedroomCount, syncAggregateCounts } from "@/lib/domain/room-configuration/counts";
import { validateCapacityConsistency } from "@/lib/domain/room-configuration/beds";
import { normalizeRoomMedia } from "@/lib/domain/room-configuration/media";

export type PublicationIssueSeverity =
  | "blocker"
  | "required"
  | "warning"
  | "recommendation"
  | "inventory"
  | "legacy";

export type PublicationIssue = {
  id: string;
  severity: PublicationIssueSeverity;
  message: string;
  wizardStep: number;
  fieldPath?: string;
  explanation: string;
  correctiveAction: string;
};

export type PublicationChecklistItem = {
  id: string;
  label: string;
  status: "complete" | "needs_attention";
  wizardStep: number;
  required: boolean;
  issueIds: string[];
};

export type PublicationEligibility = {
  canPublish: boolean;
  blockingIssues: PublicationIssue[];
  recommendations: PublicationIssue[];
  inventoryBlockers: PublicationIssue[];
  legacyWarnings: PublicationIssue[];
  checklist: PublicationChecklistItem[];
  issues: PublicationIssue[];
};

const FIELD_STEP: Record<string, number> = {
  name: 1,
  slug: 1,
  description: 1,
  shortDescription: 1,
  roomType: 1,
  category: 1,
  bedrooms: 2,
  maxGuests: 2,
  bedConfiguration: 2,
  bathrooms: 3,
  bathroomConfigurations: 3,
  amenityIds: 4,
  amenities: 4,
  images: 5,
  media: 5,
  physicalRooms: 6,
  physicalRoomCountHint: 6,
  pricePerNight: 7,
  currency: 7,
  minStayNights: 7,
  maxStayNights: 7,
};

function issue(partial: Omit<PublicationIssue, "explanation" | "correctiveAction"> & Partial<PublicationIssue>): PublicationIssue {
  return {
    explanation: partial.explanation ?? partial.message,
    correctiveAction: partial.correctiveAction ?? "Open the related wizard step and complete the missing information.",
    ...partial,
  };
}

function fieldStep(field: string): number {
  return FIELD_STEP[field] ?? 8;
}

export function evaluatePublicationEligibility(values: RoomWizardFormValues): PublicationIssue[] {
  return evaluatePublicationEligibilityReport(values).issues;
}

export function evaluatePublicationEligibilityReport(values: RoomWizardFormValues): PublicationEligibility {
  const synced = syncAggregateCounts(values);
  const issues: PublicationIssue[] = [];
  const parsed = publishRoomWizardSchema.safeParse(synced);

  if (!parsed.success) {
    for (const schemaIssue of parsed.error.issues) {
      const field = String(schemaIssue.path[0] ?? "unknown");
      const fieldPath = schemaIssue.path.map(String).join(".");
      issues.push(
        issue({
          id: `required:${fieldPath || field}`,
          severity: "required",
          message: schemaIssue.message,
          wizardStep: fieldStep(field),
          fieldPath,
          explanation: schemaIssue.message,
          correctiveAction: `Go to step ${fieldStep(field)} and correct ${fieldPath || field}.`,
        })
      );
    }
  }

  const bedroomCount = resolveBedroomCount(synced);
  if (bedroomCount < 1 || (synced.bedConfiguration?.bedrooms?.length ?? 0) < 1) {
    issues.push(
      issue({
        id: "required:sleeping",
        severity: "required",
        message: "Add at least one bedroom with a sleeping arrangement.",
        wizardStep: 2,
        fieldPath: "bedConfiguration.bedrooms",
        explanation: "Guests need a configured bedroom before this listing can be published.",
        correctiveAction: "Add a bedroom and choose the bed type.",
      })
    );
  }

  const bathroomCount = resolveBathroomCount(synced);
  if (bathroomCount < 1) {
    issues.push(
      issue({
        id: "required:bathrooms",
        severity: "required",
        message: "Add at least one bathroom.",
        wizardStep: 3,
        fieldPath: "bathroomConfigurations",
        explanation: "Publication requires at least one bathroom configuration.",
        correctiveAction: "Add a private or ensuite bathroom.",
      })
    );
  }

  const media = normalizeRoomMedia(synced.media, synced.images);
  if (media.length === 0) {
    issues.push(
      issue({
        id: "required:photos",
        severity: "required",
        message: "At least one photo is required.",
        wizardStep: 5,
        fieldPath: "images",
        explanation: "A cover photo is required before guests can see this listing.",
        correctiveAction: "Upload or add at least one photo and keep a cover selected.",
      })
    );
  } else if (!media.some((item) => item.isCover) && !media[0]) {
    issues.push(
      issue({
        id: "required:cover",
        severity: "required",
        message: "Select a cover photo.",
        wizardStep: 5,
        fieldPath: "media",
        explanation: "The public listing uses the cover photo as the primary image.",
        correctiveAction: "Mark one photo as the cover.",
      })
    );
  }

  const physicalCount = synced.physicalRooms?.length ?? 0;
  if (!isInventoryV2Enabled() && physicalCount > 1) {
    issues.push(
      issue({
        id: "inventory:multi_unit",
        severity: "inventory",
        message:
          "Multi-unit publish requires Inventory V2. Reduce physical rooms to one listing unit, or keep this as a draft.",
        wizardStep: 6,
        fieldPath: "physicalRooms",
        explanation:
          "Inventory V2 is disabled. Publishing more than one physical unit would activate inventory this phase is not allowed to turn on.",
        correctiveAction: "Remove extra planned units or leave the listing unpublished until V2 is approved.",
      })
    );
  }

  if (physicalCount === 0) {
    issues.push(
      issue({
        id: "legacy:no_physical_units",
        severity: "legacy",
        message: "No physical rooms are configured. Legacy publication remains available while Inventory V2 is disabled.",
        wizardStep: 6,
        fieldPath: "physicalRooms",
        explanation:
          "This listing can publish as a legacy room type. Physical unit mapping is required later for inventory activation, not for this publication.",
        correctiveAction: "Optionally add one planned physical room, or continue with legacy publication.",
      })
    );
  }

  for (const warning of validateCapacityConsistency(synced)) {
    issues.push(
      issue({
        id: `warning:${warning}`,
        severity: "warning",
        message: warning,
        wizardStep: 2,
        fieldPath: "maxGuests",
        explanation: warning,
        correctiveAction: "Review occupancy and bed counts so they describe the same room.",
      })
    );
  }

  if (!synced.roomType) {
    issues.push(
      issue({
        id: "recommendation:roomType",
        severity: "recommendation",
        message: "Accommodation type is not set.",
        wizardStep: 1,
        fieldPath: "roomType",
        explanation: "Classification helps staff distinguish listings. It is recommended, not required to publish.",
        correctiveAction: "Choose an accommodation type such as Double Room.",
      })
    );
  }

  if ((synced.amenityIds?.length ?? 0) === 0 && (synced.amenities?.length ?? 0) === 0) {
    issues.push(
      issue({
        id: "recommendation:amenities",
        severity: "recommendation",
        message: "No amenities are selected.",
        wizardStep: 4,
        fieldPath: "amenityIds",
        explanation: "Amenities help guests compare rooms. They are recommended, not required to publish.",
        correctiveAction: "Select the facilities that apply to this room.",
      })
    );
  }

  if (synced.minStayNights && synced.maxStayNights && synced.minStayNights > synced.maxStayNights) {
    issues.push(
      issue({
        id: "blocker:stay_range",
        severity: "blocker",
        message: "Minimum stay cannot exceed maximum stay.",
        wizardStep: 7,
        fieldPath: "minStayNights",
        explanation: "Stay rules must be internally consistent.",
        correctiveAction: "Lower the minimum stay or raise the maximum stay.",
      })
    );
  }

  const uniqueIssues = dedupeIssues(issues);
  const blockingIssues = uniqueIssues.filter(
    (item) => item.severity === "blocker" || item.severity === "required" || item.severity === "inventory"
  );
  const recommendations = uniqueIssues.filter(
    (item) => item.severity === "recommendation" || item.severity === "warning"
  );
  const inventoryBlockers = uniqueIssues.filter((item) => item.severity === "inventory");
  const legacyWarnings = uniqueIssues.filter((item) => item.severity === "legacy");

  return {
    canPublish: blockingIssues.length === 0,
    blockingIssues,
    recommendations,
    inventoryBlockers,
    legacyWarnings,
    checklist: buildChecklist(synced, uniqueIssues),
    issues: uniqueIssues,
  };
}

export function isPublicationBlocked(issues: PublicationIssue[]): boolean {
  return issues.some((i) => i.severity === "blocker" || i.severity === "required" || i.severity === "inventory");
}

function dedupeIssues(issues: PublicationIssue[]): PublicationIssue[] {
  const seen = new Set<string>();
  const out: PublicationIssue[] = [];
  for (const item of issues) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function buildChecklist(values: RoomWizardFormValues, issues: PublicationIssue[]): PublicationChecklistItem[] {
  const media = normalizeRoomMedia(values.media, values.images);
  const items: Array<Omit<PublicationChecklistItem, "status" | "issueIds"> & { match: (issue: PublicationIssue) => boolean }> = [
    {
      id: "identity",
      label: "Room identity",
      wizardStep: 1,
      required: true,
      match: (i) => i.fieldPath === "name" || i.fieldPath === "slug" || i.id.includes("name") || i.id.includes("slug"),
    },
    {
      id: "description",
      label: "Description",
      wizardStep: 1,
      required: true,
      match: (i) => (i.fieldPath ?? "").startsWith("description"),
    },
    {
      id: "occupancy",
      label: "Guest occupancy",
      wizardStep: 2,
      required: true,
      match: (i) => (i.fieldPath ?? "").startsWith("maxGuests"),
    },
    {
      id: "sleeping",
      label: "Sleeping arrangements",
      wizardStep: 2,
      required: true,
      match: (i) =>
        i.id === "required:sleeping" ||
        (i.fieldPath ?? "").startsWith("bedrooms") ||
        (i.fieldPath ?? "").startsWith("bedConfiguration"),
    },
    {
      id: "bathrooms",
      label: "Bathrooms",
      wizardStep: 3,
      required: true,
      match: (i) => i.id === "required:bathrooms" || (i.fieldPath ?? "").startsWith("bathroom"),
    },
    {
      id: "cover",
      label: "Cover photo",
      wizardStep: 5,
      required: true,
      match: (i) =>
        i.id === "required:photos" ||
        i.id === "required:cover" ||
        (i.fieldPath ?? "").startsWith("images") ||
        (i.fieldPath ?? "").startsWith("media"),
    },
    {
      id: "price",
      label: "Base price",
      wizardStep: 7,
      required: true,
      match: (i) => (i.fieldPath ?? "").startsWith("pricePerNight") || i.id === "blocker:stay_range",
    },
    {
      id: "physical",
      label: "Physical room setup",
      wizardStep: 6,
      required: true,
      match: (i) => i.severity === "inventory" || (i.fieldPath ?? "").startsWith("physicalRooms"),
    },
  ];

  return items.map((item) => {
    const related = issues.filter((entry) => item.match(entry) && (entry.severity === "required" || entry.severity === "blocker" || entry.severity === "inventory"));
    const complete =
      item.id === "cover"
        ? media.length > 0 && related.length === 0
        : related.length === 0;
    return {
      id: item.id,
      label: item.label,
      wizardStep: item.wizardStep,
      required: item.required,
      issueIds: related.map((entry) => entry.id),
      status: complete ? "complete" : "needs_attention",
    };
  });
}
