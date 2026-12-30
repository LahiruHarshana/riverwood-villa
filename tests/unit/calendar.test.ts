import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { applyBulkOperation, sourceLabel } from "@/lib/domain/calendar/bulk";
import { describeDateHeader, enumerateCalendarDates, normalizeDateSelection } from "@/lib/domain/calendar/dates";
import { evaluateStayAgainstCalendarRestrictions, resolveRestrictionForDate } from "@/lib/domain/calendar/restrictions";
import type { CalendarRestrictionDocument } from "@/lib/domain/calendar/types";
import { applyPercentAdjustment } from "@/lib/domain/rate-plans/money";

function rule(partial: Partial<CalendarRestrictionDocument>): CalendarRestrictionDocument {
  return {
    _id: new ObjectId(),
    roomTypeId: null,
    villaConfigurationId: null,
    ratePlanId: null,
    startDate: "2026-08-10",
    endDate: "2026-08-13",
    minStay: null,
    maxStay: null,
    closedToArrival: false,
    closedToDeparture: false,
    stopSell: false,
    priority: 0,
    lifecycleStatus: "active",
    internalNotes: "",
    version: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    createdBy: "tester",
    updatedBy: "tester",
    ...partial,
  };
}

describe("calendar domain", () => {
  it("generates date-only ranges without UTC day shifts", () => {
    expect(enumerateCalendarDates("2026-08-10", 3)).toEqual(["2026-08-10", "2026-08-11", "2026-08-12"]);
    expect(normalizeDateSelection(["2026-08-12", "2026-08-10", "2026-08-12"])).toEqual(["2026-08-10", "2026-08-12"]);
    const header = describeDateHeader("2026-08-14", "Asia/Colombo", "2026-08-14");
    expect(header.weekend).toBe(true);
    expect(header.today).toBe(true);
  });

  it("evaluates min stay, CTA, CTD, stop sell and checkout-exclusive nights", () => {
    const roomTypeId = new ObjectId();
    const rules = [
      rule({ roomTypeId, minStay: 3, startDate: "2026-08-10", endDate: "2026-08-12" }),
      rule({ roomTypeId, closedToArrival: true, startDate: "2026-08-11", endDate: "2026-08-11" }),
      rule({ roomTypeId, closedToDeparture: true, startDate: "2026-08-13", endDate: "2026-08-13" }),
      rule({ roomTypeId, stopSell: true, startDate: "2026-08-12", endDate: "2026-08-12" }),
    ];
    const twoNight = evaluateStayAgainstCalendarRestrictions({
      checkIn: "2026-08-10",
      checkOut: "2026-08-12",
      rules,
      roomTypeId: roomTypeId.toString(),
      globalMaxStayNights: 30,
    });
    expect(twoNight.ok).toBe(false);
    expect(twoNight.nights).toBe(2);
    expect(twoNight.nightKeys).toEqual(["2026-08-10", "2026-08-11"]);

    const threeNight = evaluateStayAgainstCalendarRestrictions({
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      rules: [rule({ roomTypeId, minStay: 3 })],
      roomTypeId: roomTypeId.toString(),
      globalMaxStayNights: 30,
    });
    expect(threeNight.ok).toBe(true);

    const cta = evaluateStayAgainstCalendarRestrictions({
      checkIn: "2026-08-11",
      checkOut: "2026-08-13",
      rules,
      roomTypeId: roomTypeId.toString(),
      globalMaxStayNights: 30,
    });
    expect(cta.reasons.some((reason) => reason.includes("Closed to arrival"))).toBe(true);

    const ctd = evaluateStayAgainstCalendarRestrictions({
      checkIn: "2026-08-10",
      checkOut: "2026-08-13",
      rules: [rule({ roomTypeId, closedToDeparture: true, startDate: "2026-08-13", endDate: "2026-08-13" })],
      roomTypeId: roomTypeId.toString(),
      globalMaxStayNights: 30,
    });
    expect(ctd.reasons.some((reason) => reason.includes("Closed to departure"))).toBe(true);

    const stop = evaluateStayAgainstCalendarRestrictions({
      checkIn: "2026-08-12",
      checkOut: "2026-08-13",
      rules: [rule({ roomTypeId, stopSell: true, startDate: "2026-08-12", endDate: "2026-08-12" })],
      roomTypeId: roomTypeId.toString(),
      globalMaxStayNights: 30,
    });
    expect(stop.ok).toBe(false);

    const checkoutExclusive = evaluateStayAgainstCalendarRestrictions({
      checkIn: "2026-08-10",
      checkOut: "2026-08-12",
      rules: [rule({ roomTypeId, stopSell: true, startDate: "2026-08-12", endDate: "2026-08-12" })],
      roomTypeId: roomTypeId.toString(),
      globalMaxStayNights: 30,
    });
    expect(checkoutExclusive.ok).toBe(true);
  });

  it("resolves overlapping restrictions deterministically and explains inheritance", () => {
    const roomTypeId = new ObjectId();
    const resolved = resolveRestrictionForDate(
      [
        rule({ minStay: 2, startDate: "2026-08-10", endDate: "2026-08-12", roomTypeId: null }),
        rule({ roomTypeId, minStay: 3, startDate: "2026-08-10", endDate: "2026-08-12" }),
      ],
      "2026-08-11",
      { roomTypeId: roomTypeId.toString() }
    );
    expect(resolved.minStay).toBe(3);
    expect(resolved.source).toBe("explicit");
  });

  it("shows plan-specific restrictions on the unfiltered calendar without changing stay matching", () => {
    const roomTypeId = new ObjectId();
    const ratePlanId = new ObjectId();
    const rules = [rule({ roomTypeId, ratePlanId, minStay: 3, stopSell: true })];
    const stay = resolveRestrictionForDate(rules, "2026-08-11", { roomTypeId: roomTypeId.toString() });
    expect(stay.minStay).toBeNull();
    expect(stay.stopSell).toBe(false);
    const calendar = resolveRestrictionForDate(
      rules,
      "2026-08-11",
      { roomTypeId: roomTypeId.toString() },
      "calendar"
    );
    expect(calendar.minStay).toBe(3);
    expect(calendar.stopSell).toBe(true);
  });

  it("calculates bulk percentages from the effective snapshot with integer rounding", () => {
    expect(applyPercentAdjustment(10000, 1000, "increase")).toBe(11000);
    expect(
      applyBulkOperation({
        operation: "increase_percent",
        currentEffectiveMinor: 15000,
        percentBps: 1000,
        currency: "USD",
        fallbackWithoutOverrideMinor: 10000,
      })
    ).toBe(16500);
    expect(
      applyBulkOperation({
        operation: "remove_overrides",
        currentEffectiveMinor: 18000,
        currency: "USD",
        fallbackWithoutOverrideMinor: 15000,
      })
    ).toBe(15000);
    expect(sourceLabel("daily_override")).toBe("Daily override");
    expect(sourceLabel("seasonal_rate")).toBe("Seasonal");
  });
});
