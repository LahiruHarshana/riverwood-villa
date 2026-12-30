import { describe, expect, it } from "vitest";
import { buildSleepingArrangementSummary } from "@/lib/domain/room-configuration/beds";
import { resolveBedroomCount, resolveBathroomCount, syncAggregateCounts } from "@/lib/domain/room-configuration/counts";
import { findDuplicateNormalizedLabels, resolveRoomAmenities } from "@/lib/domain/room-configuration/amenities";
import { imagesFromNormalizedMedia, normalizeRoomMedia } from "@/lib/domain/room-configuration/media";
import { evaluatePublicationEligibility, isPublicationBlocked } from "@/lib/domain/room-configuration/publication";
import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";

const baseFixture: RoomWizardFormValues = {
  name: "Deluxe River View Double Room",
  slug: "deluxe-river-view-double",
  description: "Synthetic description for verification with enough characters.",
  maxGuests: 2,
  bedrooms: 0,
  bathrooms: 0,
  bedConfiguration: {
    bedrooms: [{ name: "Bedroom 1", beds: [{ type: "king", quantity: 1 }] }],
    alternativeConfigurations: [],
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
    },
  ],
  amenities: ["Wi-Fi"],
  amenityIds: ["free_wifi"],
  images: ["https://images.example/1.jpg"],
  media: [],
  physicalRooms: [],
  pricePerNight: 95,
  currency: "USD",
  wizardStep: 8,
  roomViews: ["River view"],
  livingRooms: 0,
  smokingPolicy: "non_smoking",
};

describe("room configuration domain", () => {
  it("derives bedroom and bathroom counts from structured data", () => {
    expect(resolveBedroomCount(baseFixture)).toBe(1);
    expect(resolveBathroomCount(baseFixture)).toBe(1);
    const synced = syncAggregateCounts(baseFixture);
    expect(synced.bedrooms).toBe(1);
    expect(synced.bathrooms).toBe(1);
  });

  it("builds sleeping arrangement summary", () => {
    const lines = buildSleepingArrangementSummary(baseFixture);
    expect(lines[0]).toContain("Bedroom 1");
    expect(lines[0]).toContain("King Bed");
  });

  it("resolves legacy and catalog amenities without duplicates", () => {
    const resolved = resolveRoomAmenities({
      amenityIds: ["free_wifi"],
      amenities: ["Free Wi-Fi", "Desk"],
    });
    expect(resolved.some((a) => a.key === "free_wifi")).toBe(true);
    expect(findDuplicateNormalizedLabels(["Wi-Fi", "Wi-Fi"]).length).toBeGreaterThan(0);
  });

  it("enforces single cover ordering in media", () => {
    const items = normalizeRoomMedia(
      [
        { url: "https://images.example/a.jpg", sortOrder: 1 },
        { url: "https://images.example/b.jpg", isCover: true, sortOrder: 0 },
      ],
      []
    );
    expect(items[0]?.isCover).toBe(true);
    expect(imagesFromNormalizedMedia(items)[0]).toBe("https://images.example/b.jpg");
  });

  it("evaluates publication eligibility", () => {
    const issues = evaluatePublicationEligibility(syncate(baseFixture));
    expect(isPublicationBlocked(issues)).toBe(false);
  });

  it("blocks multi-unit publish when inventory v2 disabled", () => {
    const previousV2 = process.env.INVENTORY_V2;
    process.env.INVENTORY_V2 = "false";
    try {
      const issues = evaluatePublicationEligibility({
        ...syncate(baseFixture),
        physicalRooms: [{ roomNumber: "A1" }, { roomNumber: "A2" }],
      });
      expect(issues.some((i) => i.id === "inventory:multi_unit")).toBe(true);
    } finally {
      if (previousV2 === undefined) delete process.env.INVENTORY_V2;
      else process.env.INVENTORY_V2 = previousV2;
    }
  });
});

function syncate(values: RoomWizardFormValues): RoomWizardFormValues {
  return syncAggregateCounts(values);
}