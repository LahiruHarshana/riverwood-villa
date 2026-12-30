import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { ObjectId } from "mongodb";
import { createTestMongo, type TestMongo } from "../helpers/mongo-test";
import {
  loadWizardState,
  publishRoomFromWizard,
  saveRoomWizardDraft,
} from "@/lib/services/room-wizard-persistence";
import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";

function basePayload(overrides: Partial<RoomWizardFormValues> = {}): RoomWizardFormValues {
  return {
    name: "Wizard Test Room",
    slug: `wizard-test-${Date.now()}`,
    description: "A comfortable test room with enough description text.",
    maxGuests: 2,
    bedrooms: 1,
    bathrooms: 1,
    livingRooms: 0,
    smokingPolicy: "non_smoking",
    amenities: ["Wi-Fi"],
    images: ["https://example.test/room.jpg"],
    media: [],
    bedConfiguration: {
      bedrooms: [{ beds: [{ type: "double", quantity: 1 }] }],
      alternativeConfigurations: [],
      extraBedAvailable: false,
      babyCotAvailable: false,
    },
    bathroomConfigurations: [],
    physicalRooms: [{ roomNumber: "T1" }],
    pricePerNight: 120,
    currency: "USD",
    wizardStep: 8,
    ...overrides,
  };
}

describe("room wizard persistence", () => {
  let mongo: TestMongo;

  beforeAll(async () => {
    mongo = await createTestMongo("room-wizard");
  });

  afterAll(async () => {
    await mongo.stop();
  });

  const db = () => mongo.db;

  it("saves incomplete draft for a new room", async () => {
    const result = await saveRoomWizardDraft(db(), {
      payload: basePayload({ wizardStep: 2, description: "short", images: [] }),
    });
    expect(result.lifecycleStatus).toBe("draft");
    const state = await loadWizardState(db(), result.roomId);
    expect(state.room?.lifecycleStatus).toBe("draft");
  });

  it("keeps published room unchanged while editing draft snapshot", async () => {
    const created = await saveRoomWizardDraft(db(), { payload: basePayload() });
    await publishRoomFromWizard(db(), created.roomId, { payload: basePayload({ name: "Published Name" }) });

    await saveRoomWizardDraft(db(), {
      roomId: created.roomId,
      payload: basePayload({ name: "Draft Edit Name", wizardStep: 3 }),
    });

    const state = await loadWizardState(db(), created.roomId);
    expect(state.room?.name).toBe("Published Name");
    expect(state.merged?.name).toBe("Draft Edit Name");
    expect(state.draft).toBeTruthy();
  });

  it("rejects duplicate slug", async () => {
    const slug = `dup-${ObjectId.generate().toString()}`;
    await saveRoomWizardDraft(db(), { payload: basePayload({ slug }) });
    await expect(
      saveRoomWizardDraft(db(), { payload: basePayload({ slug, name: "Other" }) })
    ).rejects.toMatchObject({ code: "CONFIGURATION_CONFLICT" });
  });

  it("rejects multi-unit publish when inventory v2 disabled", async () => {
    const created = await saveRoomWizardDraft(db(), { payload: basePayload() });
    await expect(
      publishRoomFromWizard(db(), created.roomId, {
        payload: basePayload({
          physicalRooms: [
            { roomNumber: "A1" },
            { roomNumber: "A2" },
          ],
        }),
      })
    ).rejects.toMatchObject({ code: "FEATURE_DISABLED" });
  });
});