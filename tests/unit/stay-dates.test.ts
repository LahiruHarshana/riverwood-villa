import { describe, expect, it } from "vitest";
import { DomainError } from "@/lib/domain/errors";
import {
  addUtcDays,
  countNights,
  dateKey,
  enumerateNightKeys,
  parseStayDate,
  propertyLocalDateKey,
  rangesOverlap,
  validateStayRange,
} from "@/lib/services/stay-dates";

describe("stay-dates", () => {
  it("enumerates inclusive check-in exclusive check-out nights", () => {
    const checkIn = parseStayDate("2026-12-23");
    const checkOut = parseStayDate("2026-12-26");
    expect(enumerateNightKeys(checkIn, checkOut)).toEqual([
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
    ]);
    expect(countNights(checkIn, checkOut)).toBe(3);
  });

  it("supports one-night stays", () => {
    const stay = validateStayRange("2026-01-01", "2026-01-02");
    expect(stay.nightKeys).toEqual(["2026-01-01"]);
  });

  it("allows same-day turnover (no shared night)", () => {
    const a = validateStayRange("2026-03-01", "2026-03-03");
    const b = validateStayRange("2026-03-03", "2026-03-05");
    expect(a.nightKeys.includes("2026-03-03")).toBe(false);
    expect(b.nightKeys[0]).toBe("2026-03-03");
    expect(rangesOverlap(a.checkIn, a.checkOut, b.checkIn, b.checkOut)).toBe(false);
  });

  it("rejects invalid and reversed dates", () => {
    expect(() => parseStayDate("2026-02-30")).toThrow(DomainError);
    expect(() => validateStayRange("2026-05-10", "2026-05-10")).toThrow(DomainError);
    expect(() => validateStayRange("2026-05-11", "2026-05-10")).toThrow(DomainError);
    expect(() => parseStayDate("2026/01/01")).toThrow(DomainError);
  });

  it("handles leap years and month/year boundaries", () => {
    expect(validateStayRange("2024-02-28", "2024-03-01").nightKeys).toEqual(["2024-02-28", "2024-02-29"]);
    expect(() => parseStayDate("2023-02-29")).toThrow(DomainError);
    expect(addUtcDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("enforces max stay of 30 by default", () => {
    expect(() => validateStayRange("2026-01-01", "2026-02-05")).toThrow(/30/);
  });

  it("produces property-local date keys", () => {
    const key = propertyLocalDateKey(new Date("2026-06-15T18:30:00.000Z"), "Asia/Colombo");
    expect(key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(dateKey(parseStayDate(key))).toBe(key);
  });
});
