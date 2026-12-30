import { describe, expect, it } from "vitest";
import { mappingApprovalIsComplete, type InventoryMappingRow } from "@/lib/services/inventory-mapping";

function row(overrides: Partial<InventoryMappingRow> = {}): InventoryMappingRow {
  return {
    roomTypeId: "room-a",
    roomName: "Room A",
    slug: "room-a",
    bookingCount: 1,
    activeLegacyBlocks: 2,
    configuredUnits: 1,
    proposedUnitIds: ["unit-a"],
    approvalStatus: "approved",
    conflictCount: 0,
    mappingVersion: 1,
    ...overrides,
  };
}

describe("mappingApprovalIsComplete", () => {
  it("requires every occupied listing to be approved without conflicts", () => {
    expect(
      mappingApprovalIsComplete({
        rows: [row()],
        orphanBookings: 0,
        duplicateAssignments: 0,
      })
    ).toBe(true);
  });

  it("rejects incomplete, orphan or conflicting mappings", () => {
    expect(
      mappingApprovalIsComplete({
        rows: [row({ approvalStatus: "draft" })],
        orphanBookings: 0,
        duplicateAssignments: 0,
      })
    ).toBe(false);
    expect(
      mappingApprovalIsComplete({
        rows: [row()],
        orphanBookings: 1,
        duplicateAssignments: 0,
      })
    ).toBe(false);
    expect(
      mappingApprovalIsComplete({
        rows: [row({ conflictCount: 1 })],
        orphanBookings: 0,
        duplicateAssignments: 0,
      })
    ).toBe(false);
  });

  it("ignores archived leftover listings that still have historical bookings", () => {
    expect(
      mappingApprovalIsComplete({
        rows: [
          row(),
          row({
            roomTypeId: "legacy-room",
            roomName: "Legacy Room",
            slug: "legacy-room",
            lifecycleStatus: "archived",
            bookingCount: 3,
            activeLegacyBlocks: 5,
            configuredUnits: 0,
            proposedUnitIds: [],
            approvalStatus: "unmapped",
          }),
        ],
        orphanBookings: 0,
        duplicateAssignments: 0,
      })
    ).toBe(true);
  });
});
