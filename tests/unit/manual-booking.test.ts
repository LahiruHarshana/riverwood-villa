import { describe, expect, it } from "vitest";
import { DomainError } from "@/lib/domain/errors";
import {
  applyPriceDecision,
  assertLegacyCreateSupported,
  normalizeManualSource,
  quotedRoomTotal,
} from "@/lib/domain/reservations/manual-booking";

describe("manual booking domain", () => {
  it("normalizes direct website source and rejects unknown sources", () => {
    expect(normalizeManualSource("direct_website")).toBe("website");
    expect(normalizeManualSource("booking_com")).toBe("booking_com");
    expect(() => normalizeManualSource("channel_sync")).toThrow(DomainError);
  });

  it("rejects multi-room and villa creates while Inventory V2 is disabled", () => {
    expect(() =>
      assertLegacyCreateSupported({
        inventoryV2Enabled: false,
        bookingMode: "rooms",
        items: [{ quantity: 2 }],
      })
    ).toThrow(/Multi-room/);
    expect(() =>
      assertLegacyCreateSupported({
        inventoryV2Enabled: false,
        bookingMode: "entire_villa",
        items: [],
      })
    ).toThrow(/Entire-villa/);
    expect(() =>
      assertLegacyCreateSupported({
        inventoryV2Enabled: false,
        bookingMode: "rooms",
        items: [{ quantity: 1 }],
      })
    ).not.toThrow();
  });

  it("requires a reason for staff price adjustments and otherwise keeps the quoted total", () => {
    expect(applyPriceDecision({ quotedTotal: 300, priceDecision: "use_quoted_price" }).total).toBe(300);
    expect(() =>
      applyPriceDecision({
        quotedTotal: 300,
        priceDecision: "record_staff_adjustment",
        adjustedTotal: 280,
      })
    ).toThrow(/reason/);
    expect(
      applyPriceDecision({
        quotedTotal: 300,
        priceDecision: "record_staff_adjustment",
        adjustedTotal: 280,
        adjustmentReason: "Walk-in goodwill",
      }).total
    ).toBe(280);
  });

  it("quotes recorded room prices without inventing a nightly rate", () => {
    expect(quotedRoomTotal(100, 3, 1)).toBe(300);
    expect(() => quotedRoomTotal(Number.NaN, 3)).toThrow(/not recorded/);
  });
});
