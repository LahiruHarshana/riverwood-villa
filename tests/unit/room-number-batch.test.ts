import { describe, expect, it } from "vitest";
import { detectRoomNumberConflicts, generateRoomNumbers } from "@/lib/inventory/room-number-batch";
import { normalizeRoomNumber } from "@/lib/validation/inventory";

describe("room number batch", () => {
  it("generates padded prefixed numbers", () => {
    expect(generateRoomNumbers({ quantity: 4, prefix: "A", startNumber: 1, padding: 2 })).toEqual([
      "A01",
      "A02",
      "A03",
      "A04",
    ]);
  });

  it("preserves leading zeros in normalized comparison", () => {
    expect(normalizeRoomNumber("A01")).toBe(normalizeRoomNumber("a01"));
  });

  it("detects internal and external duplicates", () => {
    const existing = new Set([normalizeRoomNumber("101")]);
    const report = detectRoomNumberConflicts(["101", "101", "102"], existing);
    expect(report.internalDuplicates).toEqual(["101"]);
    expect(report.externalDuplicates).toContain("101");
  });
});