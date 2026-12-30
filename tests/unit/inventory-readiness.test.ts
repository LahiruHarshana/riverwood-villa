import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import type { Db } from "mongodb";

const {
  mockListRoomUnits,
  mockGetVillaConfiguration,
  mockValidateInventoryMapping,
  mockGetBookingSettings,
  mockVerifyInventoryV2Indexes,
} = vi.hoisted(() => ({
  mockListRoomUnits: vi.fn(),
  mockGetVillaConfiguration: vi.fn(),
  mockValidateInventoryMapping: vi.fn(),
  mockGetBookingSettings: vi.fn(),
  mockVerifyInventoryV2Indexes: vi.fn(),
}));

vi.mock("@/lib/services/room-units", () => ({ listRoomUnits: mockListRoomUnits }));
vi.mock("@/lib/services/villa-inventory", () => ({ getVillaConfiguration: mockGetVillaConfiguration }));
vi.mock("@/lib/services/inventory-mapping", () => ({ validateInventoryMapping: mockValidateInventoryMapping }));
vi.mock("@/lib/services/booking-settings", () => ({ getBookingSettings: mockGetBookingSettings }));
vi.mock("@/lib/db/inventory-indexes", () => ({ verifyInventoryV2Indexes: mockVerifyInventoryV2Indexes }));

import { buildInventoryReadinessSummary } from "@/lib/services/inventory-readiness-admin";

function makeMockDb(roomId: ObjectId) {
  return {
    collection: (name: string) => {
      if (name === "rooms") {
        return {
          find: () => ({
            project: () => ({
              toArray: async () => [{ _id: roomId, name: "River Suite" }],
            }),
          }),
        };
      }
      if (name === "inventoryNights") {
        return {
          countDocuments: async () => 0,
          aggregate: () => ({ toArray: async () => [] }),
        };
      }
      if (name === "bookingSettings") {
        return {
          findOne: async () => ({ _id: "default", maintenancePolicyAcknowledged: true }),
        };
      }
      return {};
    },
  } as unknown as Db;
}

describe("buildInventoryReadinessSummary", () => {
  const origV2 = process.env.INVENTORY_V2;
  const origCutover = process.env.INVENTORY_V2_PRODUCTION_CUTOVER;

  afterEach(() => {
    if (origV2 === undefined) delete process.env.INVENTORY_V2;
    else process.env.INVENTORY_V2 = origV2;
    if (origCutover === undefined) delete process.env.INVENTORY_V2_PRODUCTION_CUTOVER;
    else process.env.INVENTORY_V2_PRODUCTION_CUTOVER = origCutover;
  });

  it("returns productionActivationReady=false when flags or reconciliation are incomplete", async () => {
    delete process.env.INVENTORY_V2;
    delete process.env.INVENTORY_V2_PRODUCTION_CUTOVER;

    const roomId = new ObjectId();
    const unitId = new ObjectId();
    mockListRoomUnits.mockResolvedValue([
      { _id: unitId, roomTypeId: roomId, roomNumber: "101", operationalStatus: "in_service" },
    ]);
    mockGetVillaConfiguration.mockResolvedValue({ includedUnitIds: [unitId] });
    mockValidateInventoryMapping.mockResolvedValue({
      rows: [{ approvalStatus: "approved", activeLegacyBlocks: 0 }],
      duplicateAssignments: 0,
      unmappedListings: 0,
      orphanBookings: 0,
    });
    mockGetBookingSettings.mockResolvedValue({
      physicalMappingApproved: true,
      inventoryMigrationReconciled: false,
    });
    mockVerifyInventoryV2Indexes.mockResolvedValue({ ok: true, missing: [] });

    const result = await buildInventoryReadinessSummary(makeMockDb(roomId));
    expect(result.productionActivationReady).toBe(false);
    expect(result.indicators.find((i) => i.id === "legacy_blocks")?.state).toBe("needs_review");
  });

  it("computes productionActivationReady=true dynamically when all checks and gates pass", async () => {
    process.env.INVENTORY_V2 = "true";
    process.env.INVENTORY_V2_PRODUCTION_CUTOVER = "approved";

    const roomId = new ObjectId();
    const unitId = new ObjectId();
    mockListRoomUnits.mockResolvedValue([
      { _id: unitId, roomTypeId: roomId, roomNumber: "101", operationalStatus: "in_service" },
    ]);
    mockGetVillaConfiguration.mockResolvedValue({ includedUnitIds: [unitId] });
    mockValidateInventoryMapping.mockResolvedValue({
      rows: [{ approvalStatus: "approved", activeLegacyBlocks: 2 }],
      duplicateAssignments: 0,
      unmappedListings: 0,
      orphanBookings: 0,
    });
    mockGetBookingSettings.mockResolvedValue({
      physicalMappingApproved: true,
      inventoryMigrationReconciled: true,
    });
    mockVerifyInventoryV2Indexes.mockResolvedValue({ ok: true, missing: [] });

    const result = await buildInventoryReadinessSummary(makeMockDb(roomId));
    expect(result.productionActivationReady).toBe(true);
    expect(result.indicators.find((i) => i.id === "legacy_blocks")?.state).toBe("ready");
    expect(result.indicators.find((i) => i.id === "production_activation")?.state).toBe("ready");
  });
});
