import { describe, expect, it } from "vitest";
import {
  evaluatePublicationEligibilityReport,
  isPublicationBlocked,
} from "@/lib/domain/room-configuration/publication";
import { syncAggregateCounts } from "@/lib/domain/room-configuration/counts";
import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";
import { isIsolatedTestAuthRequested } from "@/lib/auth/isolated-test-auth-flags";
import { summarizePhysicalUnits } from "@/lib/inventory/unit-counts";

const visualCaptureFixture: RoomWizardFormValues = {
  name: "Deluxe River View Double Room",
  slug: "deluxe-river-view-double",
  description:
    "Synthetic riverside double room with king bed, private bathroom, and curated amenities for Phase 06 visual verification.",
  maxGuests: 2,
  bedrooms: 1,
  bathrooms: 1,
  livingRooms: 0,
  smokingPolicy: "non_smoking",
  roomViews: ["River view"],
  bedConfiguration: {
    bedrooms: [{ name: "", beds: [{ type: "double", quantity: 1 }] }],
    alternativeConfigurations: [],
    livingRoom: { enabled: false, beds: [] },
    extraBedAvailable: false,
    babyCotAvailable: false,
  },
  bathroomConfigurations: [
    {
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
    },
  ],
  amenities: ["Air conditioning", "Free Wi-Fi"],
  amenityIds: ["air_conditioning", "free_wifi"],
  images: ["/villa/villa-bedroom-canopy.jpg"],
  media: [{ id: "media_0", url: "/villa/villa-bedroom-canopy.jpg", isCover: true, sortOrder: 0 }],
  physicalRooms: [],
  pricePerNight: 95,
  currency: "USD",
  wizardStep: 8,
  category: "Premium",
  roomType: "Double Room",
};

describe("publication eligibility", () => {
  it("allows a complete legacy listing that uses site-relative photos", () => {
    const report = evaluatePublicationEligibilityReport(syncAggregateCounts(visualCaptureFixture));
    expect(report.canPublish).toBe(true);
    expect(report.checklist.every((item) => item.status === "complete" || item.id === "physical")).toBe(true);
    expect(isPublicationBlocked(report.issues)).toBe(false);
  });

  it("never reports a complete checklist while hiding a required media blocker", () => {
    const report = evaluatePublicationEligibilityReport(
      syncAggregateCounts({ ...visualCaptureFixture, images: [], media: [] })
    );
    expect(report.canPublish).toBe(false);
    expect(report.checklist.find((item) => item.id === "cover")?.status).toBe("needs_attention");
    expect(report.blockingIssues.length).toBeGreaterThan(0);
  });

  it("blocks multi-unit publication while inventory v2 is disabled", () => {
    const previousV2 = process.env.INVENTORY_V2;
    process.env.INVENTORY_V2 = "false";
    try {
      const report = evaluatePublicationEligibilityReport(
        syncAggregateCounts({
          ...visualCaptureFixture,
          physicalRooms: [{ roomNumber: "A01" }, { roomNumber: "A02" }, { roomNumber: "A03" }],
        })
      );
      expect(report.canPublish).toBe(false);
      expect(report.inventoryBlockers.some((issue) => issue.id === "inventory:multi_unit")).toBe(true);
    } finally {
      if (previousV2 === undefined) delete process.env.INVENTORY_V2;
      else process.env.INVENTORY_V2 = previousV2;
    }
  });
});

describe("physical unit counts", () => {
  it("excludes archived units from configured inventory", () => {
    const summary = summarizePhysicalUnits([
      { operationalStatus: "in_service" },
      { operationalStatus: "out_of_service" },
      { operationalStatus: "archived" },
    ]);
    expect(summary).toEqual({
      configured: 2,
      inService: 1,
      outOfService: 1,
      archived: 1,
      totalIncludingArchived: 3,
    });
  });
});

describe("isolated test auth flags", () => {
  it("cannot enable in production even if test flags are set", () => {
    expect(
      isIsolatedTestAuthRequested({
        NODE_ENV: "production",
        RIVERWOOD_ISOLATED_TEST_AUTH: "1",
        RIVERWOOD_ISOLATED_TEST_AUTH_SECRET: "secret",
        MONGODB_DB_NAME: "riverwood_test_publication",
      })
    ).toBe(false);
  });
});
