import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTestMongo, type TestMongo } from "../helpers/mongo-test";
import {
  loadWizardState,
  publishRoomFromWizard,
  saveRoomWizardDraft,
} from "@/lib/services/room-wizard-persistence";
import { getPublicRoomTypeBySlug, listPublicRoomTypes } from "@/lib/services/room-catalog";
import { createRoomUnit } from "@/lib/services/room-units";
import { summarizePhysicalUnits } from "@/lib/inventory/unit-counts";
import { listRoomUnits } from "@/lib/services/room-units";
import { updateInventoryMapping, invalidateMappingApproval } from "@/lib/services/inventory-mapping";
import { upsertVillaConfiguration } from "@/lib/services/villa-inventory";
import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";
import { COLLECTION_NAMES } from "@/lib/db/collections";

function eligiblePayload(overrides: Partial<RoomWizardFormValues> = {}): RoomWizardFormValues {
  return {
    name: "Phase 06C River Room",
    slug: `phase-06c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    description: "A complete riverside room used for isolated publication verification.",
    maxGuests: 2,
    bedrooms: 1,
    bathrooms: 1,
    livingRooms: 0,
    smokingPolicy: "non_smoking",
    amenities: ["Free Wi-Fi"],
    amenityIds: ["free_wifi"],
    images: ["/villa/villa-bedroom-canopy.jpg"],
    media: [{ url: "/villa/villa-bedroom-canopy.jpg", isCover: true, sortOrder: 0 }],
    bedConfiguration: {
      bedrooms: [{ name: "Bedroom 1", beds: [{ type: "king", quantity: 1 }] }],
      alternativeConfigurations: [{ name: "Twin setup", beds: [{ type: "single", quantity: 2 }] }],
      livingRoom: { enabled: false, beds: [] },
      extraBedAvailable: false,
      babyCotAvailable: false,
    },
    bathroomConfigurations: [
      {
        name: "Main bathroom",
        bathroomType: "private",
        ensuite: true,
        toilet: true,
        shower: true,
        bathtub: false,
        hotWater: true,
        towels: true,
        toiletPaper: true,
        toiletries: true,
        hairdryer: true,
        bidet: false,
        slippers: false,
        bathrobe: false,
        additionalToilet: false,
        accessibleShower: false,
        grabRails: false,
        customFacilities: [],
      },
      {
        name: "Guest bathroom",
        bathroomType: "private",
        ensuite: false,
        toilet: true,
        shower: true,
        bathtub: true,
        hotWater: true,
        towels: true,
        toiletPaper: true,
        toiletries: false,
        hairdryer: false,
        bidet: false,
        slippers: false,
        bathrobe: false,
        additionalToilet: false,
        accessibleShower: false,
        grabRails: false,
        customFacilities: [],
      },
    ],
    physicalRooms: [],
    pricePerNight: 95,
    currency: "USD",
    wizardStep: 8,
    roomType: "Double Room",
    ...overrides,
  };
}

describe("phase 06c isolated publication", () => {
  let mongo: TestMongo;

  beforeAll(async () => {
    mongo = await createTestMongo("phase06c");
  });

  afterAll(async () => {
    await mongo.stop();
  });

  const db = () => mongo.db;

  it("publishes an eligible listing and exposes it through public room reads", async () => {
    const payload = eligiblePayload();
    const created = await saveRoomWizardDraft(db(), { payload });
    const published = await publishRoomFromWizard(db(), created.roomId, { payload, expectedVersion: created.version });
    expect(published.lifecycleStatus).toBe("published");

    const stored = await db().collection(COLLECTION_NAMES.rooms).findOne({ _id: new ObjectId(created.roomId) });
    expect(stored?.lifecycleStatus).toBe("published");
    expect(stored?.isAvailable).toBe(true);
    expect(stored?.pricePerNight).toBe(95);
    expect(stored?.bathrooms).toBe(2);

    const publicList = await listPublicRoomTypes(db());
    expect(publicList.some((room) => room.slug === payload.slug)).toBe(true);
    const publicRoom = await getPublicRoomTypeBySlug(db(), payload.slug);
    expect(publicRoom?.name).toBe(payload.name);
  });

  it("keeps public data unchanged while a published draft is edited", async () => {
    const payload = eligiblePayload({ slug: `draft-iso-${Date.now()}` });
    const created = await saveRoomWizardDraft(db(), { payload });
    await publishRoomFromWizard(db(), created.roomId, { payload, expectedVersion: created.version });
    const bookingId = new ObjectId();
    await db().collection(COLLECTION_NAMES.bookings).insertOne({
      _id: bookingId,
      roomId: new ObjectId(created.roomId),
      guestName: "Historical Guest",
      status: "confirmed",
      snapshot: { roomName: payload.name, pricePerNight: 95 },
    });
    const blockId = new ObjectId();
    await db().collection(COLLECTION_NAMES.roomBlocks).insertOne({
      _id: blockId,
      roomId: new ObjectId(created.roomId),
      startDate: "2026-12-24",
      endDate: "2026-12-26",
      active: true,
      source: "legacy",
    });

    const published = await loadWizardState(db(), created.roomId);
    await saveRoomWizardDraft(db(), {
      roomId: created.roomId,
      expectedVersion: published.room?.version,
      payload: { ...payload, description: "Updated unpublished description for draft isolation.", pricePerNight: 110 },
    });

    const afterDraft = await loadWizardState(db(), created.roomId);
    expect(afterDraft.room?.description).toBe(payload.description);
    expect(afterDraft.room?.pricePerNight).toBe(95);
    expect(afterDraft.merged?.pricePerNight).toBe(110);

    const publicRoom = await getPublicRoomTypeBySlug(db(), payload.slug);
    expect(publicRoom?.description).toBe(payload.description);

    const draftVersion = afterDraft.merged?.version;
    await publishRoomFromWizard(db(), created.roomId, {
      payload: { ...payload, description: "Updated unpublished description for draft isolation.", pricePerNight: 110 },
      expectedVersion: draftVersion,
    });
    const updatedPublic = await getPublicRoomTypeBySlug(db(), payload.slug);
    expect(updatedPublic?.pricePerNight).toBe(110);

    const booking = await db().collection(COLLECTION_NAMES.bookings).findOne({ _id: bookingId });
    expect(booking?.snapshot).toEqual({ roomName: payload.name, pricePerNight: 95 });
    const block = await db().collection(COLLECTION_NAMES.roomBlocks).findOne({ _id: blockId });
    expect(block?.active).toBe(true);
    expect(block?.startDate).toBe("2026-12-24");
    expect(block?.endDate).toBe("2026-12-26");
  });

  it("rejects incomplete publication without changing lifecycle", async () => {
    const payload = eligiblePayload({ slug: `incomplete-${Date.now()}`, description: "too short", images: [], media: [] });
    const created = await saveRoomWizardDraft(db(), { payload: { ...payload, description: "Draft description that is long enough.", images: payload.images } });
    await expect(
      publishRoomFromWizard(db(), created.roomId, { payload, expectedVersion: created.version })
    ).rejects.toMatchObject({ code: "PUBLISH_INCOMPLETE" });
    const stored = await db().collection(COLLECTION_NAMES.rooms).findOne({ _id: new ObjectId(created.roomId) });
    expect(stored?.lifecycleStatus).toBe("draft");
  });

  it("blocks multi-unit publication and does not create live units", async () => {
    const payload = eligiblePayload({
      slug: `multi-${Date.now()}`,
      physicalRooms: [{ roomNumber: "A01" }, { roomNumber: "A02" }, { roomNumber: "A03" }],
    });
    const created = await saveRoomWizardDraft(db(), { payload });
    await expect(
      publishRoomFromWizard(db(), created.roomId, { payload, expectedVersion: created.version })
    ).rejects.toMatchObject({ code: "FEATURE_DISABLED" });
    const units = await db().collection(COLLECTION_NAMES.roomUnits).countDocuments({});
    expect(units).toBe(0);
    const stored = await db().collection(COLLECTION_NAMES.rooms).findOne({ _id: new ObjectId(created.roomId) });
    expect(stored?.lifecycleStatus).toBe("draft");
  });

  it("rejects stale draft versions without overwriting", async () => {
    const payload = eligiblePayload({ slug: `stale-${Date.now()}` });
    const created = await saveRoomWizardDraft(db(), { payload });
    await saveRoomWizardDraft(db(), {
      roomId: created.roomId,
      expectedVersion: created.version,
      payload: { ...payload, name: "Browser A name" },
    });
    await expect(
      saveRoomWizardDraft(db(), {
        roomId: created.roomId,
        expectedVersion: created.version,
        payload: { ...payload, name: "Browser B name" },
      })
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
    const state = await loadWizardState(db(), created.roomId);
    expect(state.room?.name).toBe("Browser A name");
  });

  it("rejects duplicate slugs", async () => {
    const slug = `dup-06c-${Date.now()}`;
    await saveRoomWizardDraft(db(), { payload: eligiblePayload({ slug }) });
    await expect(saveRoomWizardDraft(db(), { payload: eligiblePayload({ slug, name: "Other" }) })).rejects.toMatchObject({
      code: "CONFIGURATION_CONFLICT",
    });
  });

  it("rolls back a failed publication and keeps the previous published room", async () => {
    const payload = eligiblePayload({ slug: `rollback-${Date.now()}` });
    const created = await saveRoomWizardDraft(db(), { payload });
    await publishRoomFromWizard(db(), created.roomId, { payload, expectedVersion: created.version });
    process.env.RIVERWOOD_ISOLATED_TEST_AUTH = "1";
    process.env.RIVERWOOD_TEST_FAIL_PUBLISH = "1";
    const state = await loadWizardState(db(), created.roomId);
    await expect(
      publishRoomFromWizard(db(), created.roomId, {
        payload: { ...payload, description: "This change must roll back after simulated failure." },
        expectedVersion: state.room?.version,
      })
    ).rejects.toBeTruthy();
    process.env.RIVERWOOD_TEST_FAIL_PUBLISH = "0";
    const stored = await db().collection(COLLECTION_NAMES.rooms).findOne({ _id: new ObjectId(created.roomId) });
    expect(stored?.description).toBe(payload.description);
    expect(stored?.lifecycleStatus).toBe("published");
  });

  it("keeps configured unit counts consistent and mapping approval explicit", async () => {
    const payload = eligiblePayload({ slug: `counts-${Date.now()}` });
    const created = await saveRoomWizardDraft(db(), { payload });
    await publishRoomFromWizard(db(), created.roomId, { payload, expectedVersion: created.version });
    await createRoomUnit(db(), { roomTypeId: created.roomId, roomNumber: "A01", operationalStatus: "in_service" });
    await createRoomUnit(db(), { roomTypeId: created.roomId, roomNumber: "A02", operationalStatus: "out_of_service" });
    const archived = await createRoomUnit(db(), { roomTypeId: created.roomId, roomNumber: "A03", operationalStatus: "in_service" });
    await db().collection(COLLECTION_NAMES.roomUnits).updateOne({ _id: archived._id }, { $set: { operationalStatus: "archived" } });

    const units = await listRoomUnits(db(), { roomTypeId: created.roomId });
    expect(summarizePhysicalUnits(units).configured).toBe(2);

    const unitsForType = units.filter((unit) => unit.operationalStatus !== "archived");
    await updateInventoryMapping(
      db(),
      {
        roomTypeId: created.roomId,
        proposedUnitIds: unitsForType.map((unit) => unit._id.toString()),
        approvalStatus: "draft",
        mappingVersion: 0,
      },
      "isolated-test-admin"
    );
    const approved = await updateInventoryMapping(
      db(),
      {
        roomTypeId: created.roomId,
        proposedUnitIds: unitsForType.map((unit) => unit._id.toString()),
        approvalStatus: "approved",
        mappingVersion: 1,
      },
      "isolated-test-admin"
    );
    expect(approved.approvalStatus).toBe("approved");
    await invalidateMappingApproval(db(), created.roomId, "Room configuration changed");
    const room = await db().collection(COLLECTION_NAMES.rooms).findOne({ _id: new ObjectId(created.roomId) });
    expect((room?.inventoryMapping as { approvalStatus?: string }).approvalStatus).toBe("needs_review");
  });

  it("saves villa configuration without enabling public activation", async () => {
    const payload = eligiblePayload({ slug: `villa-${Date.now()}` });
    const created = await saveRoomWizardDraft(db(), { payload });
    const unit = await createRoomUnit(db(), { roomTypeId: created.roomId, roomNumber: `V${Date.now()}`, operationalStatus: "in_service" });
    const saved = await upsertVillaConfiguration(db(), {
      name: "Entire Villa",
      enabled: false,
      includedUnitIds: [unit._id.toString()],
      excludedUnitIds: [],
      mappingApproved: false,
    });
    expect(saved.enabled).toBe(false);
    expect(saved.includedUnitIds).toHaveLength(1);
  });
});
