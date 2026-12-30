import { describe, expect, it } from "vitest";
import { formatMoney, reservationReference, reservationReferenceLabel } from "@/lib/admin/format";

describe("formatMoney", () => {
  it("formats USD with two decimals", () => {
    expect(formatMoney(240, "USD")).toBe("USD 240.00");
    expect(formatMoney(660, "USD")).toBe("USD 660.00");
  });

  it("formats LKR without decimals", () => {
    expect(formatMoney(85000, "LKR")).toBe("LKR 85,000");
  });
});

describe("reservationReference", () => {
  it("prefers bookingReference", () => {
    expect(
      reservationReference({ id: "fixture-booking-lkr", bookingReference: "RW-2025-LKR-06" })
    ).toBe("RW-2025-LKR-06");
  });

  it("labels human-readable references without breaking words", () => {
    expect(
      reservationReferenceLabel({ id: "x", bookingReference: "RW-2025-LKR-06" })
    ).toBe("RW-2025-LKR-06");
  });
});