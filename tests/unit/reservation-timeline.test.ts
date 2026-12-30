import { describe, expect, it } from "vitest";
import {
  assignmentLabel,
  barsOverlap,
  checkoutExclusiveNightKeys,
  displayStateForReservation,
  legacyRoomTypeLabel,
  packOverlappingBars,
  placeStayOnTimeline,
  timelineStatusColor,
  unmappedRoomTypeLabel,
} from "@/lib/domain/reservations/timeline";

describe("reservation timeline domain", () => {
  it("places stays on checkout-exclusive nights", () => {
    expect(checkoutExclusiveNightKeys("2026-11-10", "2026-11-13")).toEqual(["2026-11-10", "2026-11-11", "2026-11-12"]);
    const placed = placeStayOnTimeline({
      checkIn: "2026-11-10",
      checkOut: "2026-11-13",
      dates: ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"],
    });
    expect(placed.nightKeys).toEqual(["2026-11-10", "2026-11-11", "2026-11-12"]);
    expect(placed.startIndex).toBe(1);
    expect(placed.span).toBe(3);
    expect(placed.departureDate).toBe("2026-11-13");
    expect(placed.nightKeys).not.toContain("2026-11-13");
  });

  it("packs overlapping bars onto separate lanes", () => {
    const packed = packOverlappingBars([
      { id: "a", startIndex: 0, span: 3 },
      { id: "b", startIndex: 2, span: 2 },
      { id: "c", startIndex: 5, span: 1 },
    ]);
    expect(barsOverlap({ id: "a", startIndex: 0, span: 3 }, { id: "b", startIndex: 2, span: 2 })).toBe(true);
    expect(packed.find((bar) => bar.id === "a")?.lane).toBe(0);
    expect(packed.find((bar) => bar.id === "b")?.lane).toBe(1);
    expect(packed.find((bar) => bar.id === "c")?.lane).toBe(0);
  });

  it("maps status colors and reservation display states", () => {
    expect(displayStateForReservation("pending")).toBe("pending_hold");
    expect(displayStateForReservation("confirmed")).toBe("confirmed");
    expect(displayStateForReservation("checked_in")).toBe("checked_in");
    expect(timelineStatusColor("pending_hold")).toBe("amber");
    expect(timelineStatusColor("confirmed")).toBe("blue");
    expect(timelineStatusColor("checked_in")).toBe("green");
    expect(timelineStatusColor("maintenance")).toBe("slate");
  });

  it("labels legacy and unmapped rows without inventing a unit assignment", () => {
    expect(legacyRoomTypeLabel("Deluxe Double Room")).toContain("Physical unit not assigned");
    expect(unmappedRoomTypeLabel("Family Room")).toContain("Unmapped");
    expect(assignmentLabel({ inventoryV2Enabled: false, assignedUnitIds: ["unit-1"] })).toBe("Physical unit not assigned");
  });
});
