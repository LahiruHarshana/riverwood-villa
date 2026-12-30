import fs from "node:fs";
import path from "node:path";
import { ObjectId, type ClientSession, type Db } from "mongodb";
import { COLLECTION_NAMES, getCollection } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { isRoomPubliclyVisible, resolveLifecycleStatus } from "@/lib/domain/rooms/publication";
import type { RoomLifecycleStatus, RoomTypeDocument } from "@/lib/domain/rooms/types";
import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { syncAggregateCounts } from "@/lib/domain/room-configuration/counts";
import {
  evaluatePublicationEligibilityReport,
} from "@/lib/domain/room-configuration/publication";
import {
  draftRoomWizardSchema,
  type RoomWizardFormValues,
} from "@/lib/validation/room-wizard";
import { assertSlugAvailableForWrite } from "@/lib/services/room-catalog";
import { invalidateMappingApproval } from "@/lib/services/inventory-mapping";

function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (nested === null) continue;
      out[key] = stripNulls(nested);
    }
    return out;
  }
  return value;
}

export type RoomDraftDocument = {
  _id: ObjectId;
  roomTypeId: ObjectId | null;
  payload: RoomWizardFormValues;
  wizardStep: number;
  version: number;
  updatedAt: Date;
  createdAt: Date;
};

export type WizardSaveResult = {
  roomId: string;
  lifecycleStatus: RoomLifecycleStatus;
  wizardStep: number;
  version: number;
  lastSavedAt: string;
  hasPublishedSnapshot: boolean;
};

function mediaToImages(media: RoomWizardFormValues["media"], images: string[]): string[] {
  if (media?.length) {
    const sorted = [...media].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const cover = sorted.find((m) => m.isCover)?.url;
    const urls = sorted.map((m) => m.url).filter(Boolean);
    if (cover) {
      return [cover, ...urls.filter((u) => u !== cover)];
    }
    return urls.length ? urls : images;
  }
  return images;
}

function mapPayloadToRoomDocument(payload: RoomWizardFormValues, existing?: Partial<RoomTypeDocument>) {
  const synced = syncAggregateCounts(payload);
  const images = mediaToImages(synced.media, synced.images);
  const now = new Date();
  return {
    name: synced.name,
    internalName: synced.internalName || synced.name,
    slug: synced.slug,
    category: synced.category,
    description: synced.description || "",
    shortDescription: synced.shortDescription,
    pricePerNight: Number(synced.pricePerNight ?? existing?.pricePerNight ?? 0),
    currency: synced.currency,
    maxGuests: synced.maxGuests,
    maxAdults: synced.maxAdults,
    maxChildren: synced.maxChildren,
    maxInfants: synced.maxInfants,
    bedrooms: synced.bedrooms,
    bathrooms: synced.bathrooms,
    livingRooms: synced.livingRooms,
    sizeValue: synced.sizeValue,
    sizeUnit: synced.sizeUnit,
    smokingPolicy: synced.smokingPolicy,
    roomViews: synced.roomViews,
    bedConfiguration: synced.bedConfiguration,
    bathroomConfigurations: synced.bathroomConfigurations,
    roomType: synced.roomType,
    amenities: synced.amenities,
    images,
    media: synced.media,
    physicalRoomCountHint: synced.physicalRoomCountHint,
    physicalRoomsDraft: synced.physicalRooms,
    wizardStep: synced.wizardStep,
    configurationComplete: false,
    updatedAt: now,
  };
}

export async function loadWizardState(db: Db, roomId: string): Promise<{
  room: RoomTypeDocument | null;
  draft: RoomDraftDocument | null;
  merged: RoomWizardFormValues | null;
}> {
  const rooms = getCollection<RoomTypeDocument>(db, COLLECTION_NAMES.rooms);
  const roomObjectId = ObjectId.isValid(roomId) ? new ObjectId(roomId) : null;
  if (!roomObjectId) return { room: null, draft: null, merged: null };

  const room = await rooms.findOne({ _id: roomObjectId });
  if (!room) return { room: null, draft: null, merged: null };

  const drafts = db.collection<RoomDraftDocument>(COLLECTION_NAMES.roomDrafts);
  const draft = await drafts.findOne({ roomTypeId: roomObjectId }, { sort: { updatedAt: -1 } });

  const base: RoomWizardFormValues = {
    category: room.category,
    roomType: (room as RoomTypeDocument & { roomType?: string }).roomType,
    name: room.name,
    internalName: room.internalName,
    slug: room.slug,
    physicalRoomCountHint: (room as RoomTypeDocument & { physicalRoomCountHint?: number }).physicalRoomCountHint,
    sizeValue: room.sizeValue,
    sizeUnit: room.sizeUnit,
    bedrooms: room.bedrooms,
    bathrooms: room.bathrooms,
    livingRooms: room.livingRooms ?? 0,
    smokingPolicy: (room.smokingPolicy as RoomWizardFormValues["smokingPolicy"]) || "non_smoking",
    shortDescription: room.shortDescription,
    description: room.description,
    maxGuests: room.maxGuests,
    maxAdults: room.maxAdults,
    maxChildren: room.maxChildren,
    maxInfants: room.maxInfants,
    bedConfiguration: {
      bedrooms: room.bedConfiguration?.bedrooms ?? [],
      alternativeConfigurations: room.bedConfiguration?.alternativeConfigurations ?? [],
      livingRoom: {
        enabled: room.bedConfiguration?.livingRoom?.enabled ?? false,
        beds: room.bedConfiguration?.livingRoom?.beds ?? [],
      },
      extraBedAvailable: room.bedConfiguration?.extraBedAvailable ?? false,
      babyCotAvailable: room.bedConfiguration?.babyCotAvailable ?? false,
      extraBedQty: room.bedConfiguration?.extraBedQty,
      babyCotQty: room.bedConfiguration?.babyCotQty,
    },
    bathroomConfigurations: Array.isArray(room.bathroomConfigurations)
      ? (room.bathroomConfigurations as RoomWizardFormValues["bathroomConfigurations"])
      : [],
    roomViews: (room as RoomTypeDocument & { roomViews?: string[] }).roomViews ?? [],
    amenities: room.amenities || [],
    amenityIds: [],
    images: room.images || [],
    media: room.media || [],
    physicalRooms: (room as RoomTypeDocument & { physicalRoomsDraft?: RoomWizardFormValues["physicalRooms"] }).physicalRoomsDraft || [],
    pricePerNight: room.pricePerNight,
    currency: (room.currency as RoomWizardFormValues["currency"]) || "USD",
    wizardStep: room.wizardStep || 1,
    version: room.version || 1,
  };

  const mergedRaw = draft ? { ...base, ...draft.payload, wizardStep: draft.wizardStep, version: draft.version } : base;
  const merged = syncAggregateCounts(mergedRaw);

  return { room, draft, merged };
}

export async function saveRoomWizardDraft(
  db: Db,
  input: {
    roomId?: string;
    payload: unknown;
    expectedVersion?: number;
  }
): Promise<WizardSaveResult> {
  const payload = syncAggregateCounts(draftRoomWizardSchema.parse(stripNulls(input.payload)) as RoomWizardFormValues);
  const slug = payload.slug;
  if (slug) {
    const slugCheck = await assertSlugAvailableForWrite(db, slug, input.roomId);
    if (!slugCheck.ok) {
      throw new DomainError("CONFIGURATION_CONFLICT", "This URL slug is already in use.");
    }
  }

  const rooms = getCollection<RoomTypeDocument>(db, COLLECTION_NAMES.rooms);
  const drafts = db.collection<RoomDraftDocument>(COLLECTION_NAMES.roomDrafts);
  const now = new Date();

  if (!input.roomId) {
    if (!payload.name || !payload.slug) {
      throw new DomainError("VALIDATION_ERROR", "Name and slug are required to start a draft.");
    }
    const doc = {
      ...mapPayloadToRoomDocument(payload),
      lifecycleStatus: "draft" as const,
      isAvailable: false,
      status: "inactive",
      schemaVersion: 2,
      version: 1,
      createdAt: now,
    };
    const result = await rooms.insertOne(doc as unknown as RoomTypeDocument);
    const roomId = result.insertedId.toString();
    return {
      roomId,
      lifecycleStatus: "draft",
      wizardStep: payload.wizardStep || 1,
      version: 1,
      lastSavedAt: now.toISOString(),
      hasPublishedSnapshot: false,
    };
  }

  const roomObjectId = new ObjectId(input.roomId);
  const existing = await rooms.findOne({ _id: roomObjectId });
  if (!existing) throw new DomainError("NOT_FOUND", "Room not found");

  const lifecycle = resolveLifecycleStatus(existing);
  const existingDraft = await drafts.findOne({ roomTypeId: roomObjectId }, { sort: { updatedAt: -1 } });
  const currentVersion =
    lifecycle === "published" && existingDraft ? existingDraft.version : (existing.version ?? 1);
  if (input.expectedVersion && input.expectedVersion !== currentVersion) {
    throw new DomainError("STALE_VERSION", "This room was updated elsewhere. Reload and try again.");
  }

  const nextVersion = currentVersion + 1;

  if (lifecycle === "published") {
    await drafts.updateOne(
      { roomTypeId: roomObjectId },
      {
        $set: {
          roomTypeId: roomObjectId,
          payload,
          wizardStep: payload.wizardStep || 1,
          version: nextVersion,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now, _id: new ObjectId() },
      },
      { upsert: true }
    );

    await invalidateMappingApproval(db, input.roomId, "Published room draft configuration changed.");
    return {
      roomId: input.roomId,
      lifecycleStatus: "published",
      wizardStep: payload.wizardStep || 1,
      version: nextVersion,
      lastSavedAt: now.toISOString(),
      hasPublishedSnapshot: true,
    };
  }

  const update = mapPayloadToRoomDocument(payload, existing);
  await rooms.updateOne(
    { _id: roomObjectId },
    {
      $set: {
        ...update,
        lifecycleStatus: "draft",
        isAvailable: false,
        status: "inactive",
        version: nextVersion,
      } as unknown as Partial<RoomTypeDocument>,
    }
  );

  return {
    roomId: input.roomId,
    lifecycleStatus: "draft",
    wizardStep: payload.wizardStep || 1,
    version: nextVersion,
    lastSavedAt: now.toISOString(),
    hasPublishedSnapshot: false,
  };
}

function shouldSimulatePublishFailure(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  if (process.env.RIVERWOOD_ISOLATED_TEST_AUTH !== "1") return false;
  if (process.env.RIVERWOOD_TEST_FAIL_PUBLISH === "1") return true;
  return fs.existsSync(path.join(process.cwd(), ".tmp-isolated-fail-publish"));
}

export async function publishRoomFromWizard(
  db: Db,
  roomId: string,
  input: { payload: unknown; expectedVersion?: number }
): Promise<WizardSaveResult> {
  const parsed = draftRoomWizardSchema.parse(stripNulls(input.payload)) as RoomWizardFormValues;
  const payload = syncAggregateCounts(parsed);
  const eligibility = evaluatePublicationEligibilityReport(payload);

  if (!eligibility.canPublish) {
    const first = eligibility.blockingIssues[0];
    const multiUnit = eligibility.inventoryBlockers.some((item) => item.id === "inventory:multi_unit");
    throw new DomainError(
      multiUnit ? "FEATURE_DISABLED" : "PUBLISH_INCOMPLETE",
      first?.message || "This listing is not eligible to publish.",
      { details: eligibility }
    );
  }

  const physicalCount = payload.physicalRooms?.length || 0;
  if (!isInventoryV2Enabled() && physicalCount > 1) {
    throw new DomainError(
      "FEATURE_DISABLED",
      "Multi-unit activation is not available until inventory v2 is enabled. Publish as a single listing or reduce proposed physical rooms."
    );
  }

  const slugCheck = await assertSlugAvailableForWrite(db, payload.slug, roomId);
  if (!slugCheck.ok) {
    throw new DomainError("CONFIGURATION_CONFLICT", "This URL slug is already in use.");
  }

  const rooms = getCollection<RoomTypeDocument>(db, COLLECTION_NAMES.rooms);
  const roomObjectId = new ObjectId(roomId);
  const existing = await rooms.findOne({ _id: roomObjectId });
  if (!existing) throw new DomainError("NOT_FOUND", "Room not found");

  const drafts = db.collection<RoomDraftDocument>(COLLECTION_NAMES.roomDrafts);
  const existingDraft = await drafts.findOne({ roomTypeId: roomObjectId }, { sort: { updatedAt: -1 } });
  const lifecycle = resolveLifecycleStatus(existing);
  const currentVersion =
    lifecycle === "published" && existingDraft ? existingDraft.version : (existing.version ?? 1);
  if (input.expectedVersion && input.expectedVersion !== currentVersion) {
    throw new DomainError("STALE_VERSION", "This room was updated elsewhere. Reload and try again.");
  }

  const now = new Date();
  const mapped = mapPayloadToRoomDocument(payload, existing);
  const nextVersion = (existing.version ?? 1) + 1;

  const applyPublish = async (session?: ClientSession) => {
    await rooms.updateOne(
      { _id: roomObjectId },
      {
        $set: {
          ...mapped,
          lifecycleStatus: "published",
          isAvailable: true,
          status: "active",
          publishedAt: now,
          configurationComplete: true,
          version: nextVersion,
        } as unknown as Partial<RoomTypeDocument>,
      },
      { session }
    );

    if (shouldSimulatePublishFailure()) {
      throw new DomainError("TRANSACTION_UNAVAILABLE", "Simulated publication failure.");
    }

    await drafts.deleteMany({ roomTypeId: roomObjectId }, { session });
  };

  const session = db.client.startSession();
  try {
    await session.withTransaction(async () => {
      await applyPublish(session);
    });
  } finally {
    await session.endSession();
  }

  await invalidateMappingApproval(db, roomId, "Room publication changed listing configuration.");

  return {
    roomId,
    lifecycleStatus: "published",
    wizardStep: payload.wizardStep,
    version: nextVersion,
    lastSavedAt: now.toISOString(),
    hasPublishedSnapshot: true,
  };
}

export function roomHasActiveDraft(draft: RoomDraftDocument | null, room: RoomTypeDocument): boolean {
  return Boolean(draft && isRoomPubliclyVisible(room));
}