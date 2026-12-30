import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { DomainError } from "@/lib/domain/errors";
import { convertMoney, money } from "@/lib/domain/money/money";
import { applyFixedAdjustment, applyPercentAdjustment, parseMajorAmountToMinor, percentOfMinor } from "@/lib/domain/rate-plans/money";
import { resolveNightlyRate } from "@/lib/domain/rate-plans/pricing";
import { validatePlanDependencies } from "@/lib/domain/rate-plans/dependencies";
import { evaluateRatePlanEligibility, validateRestrictionConfig, checkoutExclusiveNightCount } from "@/lib/domain/rate-plans/restrictions";
import { calculateDepositPreview, validatePaymentPolicy } from "@/lib/domain/rate-plans/payment";
import { validateCancellationPolicy } from "@/lib/domain/rate-plans/cancellation";
import { defaultCancellationPolicy, defaultMealPlan, defaultPaymentPolicy, defaultRestrictions } from "@/lib/domain/rate-plans/defaults";
import type { RatePlanDocument } from "@/lib/domain/rate-plans/types";

function plan(partial: Partial<RatePlanDocument> & Pick<RatePlanDocument, "pricingMode" | "publicName">): RatePlanDocument {
  const id = partial._id || new ObjectId();
  return {
    _id: id,
    code: partial.code || partial.publicName.toUpperCase().replace(/\s+/g, "_"),
    normalizedCode: partial.normalizedCode || partial.publicName.toUpperCase().replace(/\s+/g, "_"),
    publicName: partial.publicName,
    internalName: partial.internalName || partial.publicName,
    publicDescription: "",
    internalNotes: "",
    lifecycleStatus: partial.lifecycleStatus || "active",
    publicBookingEnabled: false,
    currency: partial.currency || "USD",
    pricingMode: partial.pricingMode,
    applicableRoomTypeIds: partial.applicableRoomTypeIds || [],
    appliesToEntireVilla: partial.appliesToEntireVilla || false,
    villaConfigurationId: partial.villaConfigurationId || null,
    parentRatePlanId: partial.parentRatePlanId || null,
    adjustmentDirection: partial.adjustmentDirection || null,
    adjustmentPercentBps: partial.adjustmentPercentBps ?? null,
    adjustmentAmountMinor: partial.adjustmentAmountMinor ?? null,
    independentRates: partial.independentRates || [],
    villaIndependentNightlyMinor: partial.villaIndependentNightlyMinor ?? null,
    mealPlan: partial.mealPlan || defaultMealPlan(),
    cancellationPolicy: partial.cancellationPolicy || defaultCancellationPolicy(),
    paymentPolicy: partial.paymentPolicy || defaultPaymentPolicy(),
    restrictions: partial.restrictions || defaultRestrictions(),
    includedServices: [],
    displayOrder: 0,
    version: 1,
    needsAttention: false,
    attentionReasons: [],
    createdBy: "test",
    updatedBy: "test",
    createdAt: new Date(),
    updatedAt: new Date(),
    archivedAt: null,
    archivedBy: null,
    schemaVersion: 1,
  };
}

const roomId = new ObjectId();
const room = {
  roomTypeId: roomId.toString(),
  name: "Deluxe River View Double Room",
  pricePerNight: 100,
  currency: "USD" as const,
};

describe("rate plan pricing engine", () => {
  it("resolves room base prices from legacy major units", () => {
    const standard = plan({ publicName: "Standard Rate", pricingMode: "room_base", applicableRoomTypeIds: [roomId] });
    const resolved = resolveNightlyRate({
      plan: standard,
      plansById: new Map([[standard._id.toString(), standard]]),
      target: { kind: "room_type", roomTypeId: roomId.toString() },
      room,
      villa: null,
    });
    expect(resolved.nightlyMinor).toBe(10000);
  });

  it("resolves independent room-specific prices", () => {
    const independent = plan({
      publicName: "Independent",
      pricingMode: "independent",
      applicableRoomTypeIds: [roomId],
      independentRates: [{ roomTypeId: roomId, amountMinor: 12500 }],
    });
    const resolved = resolveNightlyRate({
      plan: independent,
      plansById: new Map([[independent._id.toString(), independent]]),
      target: { kind: "room_type", roomTypeId: roomId.toString() },
      room,
      villa: null,
    });
    expect(resolved.nightlyMinor).toBe(12500);
  });

  it("applies percentage decrease and increase with half-up rounding", () => {
    expect(applyPercentAdjustment(10000, 1500, "decrease")).toBe(8500);
    expect(applyPercentAdjustment(10000, 1000, "increase")).toBe(11000);
    expect(percentOfMinor(11500, 1000)).toBe(1150);
    expect(applyPercentAdjustment(11500, 1000, "decrease")).toBe(10350);
  });

  it("applies fixed adjustments in both directions", () => {
    expect(applyFixedAdjustment(10000, 1500, "increase", "USD", "USD")).toBe(11500);
    expect(applyFixedAdjustment(10000, 1000, "decrease", "USD", "USD")).toBe(9000);
  });

  it("resolves multi-level derived pricing", () => {
    const standard = plan({ publicName: "Standard Rate", pricingMode: "room_base", applicableRoomTypeIds: [roomId] });
    const breakfast = plan({
      publicName: "Breakfast Included",
      pricingMode: "derived_fixed",
      applicableRoomTypeIds: [roomId],
      parentRatePlanId: standard._id,
      adjustmentDirection: "increase",
      adjustmentAmountMinor: 1500,
    });
    const breakfastNr = plan({
      publicName: "Breakfast Non-refundable",
      pricingMode: "derived_percent",
      applicableRoomTypeIds: [roomId],
      parentRatePlanId: breakfast._id,
      adjustmentDirection: "decrease",
      adjustmentPercentBps: 1000,
    });
    const plansById = new Map([
      [standard._id.toString(), standard],
      [breakfast._id.toString(), breakfast],
      [breakfastNr._id.toString(), breakfastNr],
    ]);
    const resolved = resolveNightlyRate({
      plan: breakfastNr,
      plansById,
      target: { kind: "room_type", roomTypeId: roomId.toString() },
      room,
      villa: null,
    });
    expect(resolved.nightlyMinor).toBe(10350);
    expect(resolved.chain).toHaveLength(3);
  });

  it("converts major units and rejects invalid money", () => {
    expect(parseMajorAmountToMinor(103.5, "USD")).toBe(10350);
    expect(() => applyPercentAdjustment(100, 20000, "decrease")).toThrow(DomainError);
    expect(() => applyFixedAdjustment(1000, 1500, "decrease", "USD", "USD")).toThrow(DomainError);
  });

  it("requires explicit FX for cross-currency conversion", () => {
    expect(() => convertMoney(money(10000, "USD"), "LKR", null)).toThrow(DomainError);
    const converted = convertMoney(money(10000, "USD"), "LKR", {
      from: "USD",
      to: "LKR",
      rate: "300",
      asOf: "2026-01-01",
    });
    expect(converted.amountMinor).toBe(3_000_000);
  });

  it("supports LKR minor units", () => {
    expect(parseMajorAmountToMinor(30000, "LKR")).toBe(3_000_000);
  });
});

describe("rate plan dependencies and restrictions", () => {
  it("detects self and circular dependencies", () => {
    const a = plan({ publicName: "A", pricingMode: "derived_percent", parentRatePlanId: new ObjectId() });
    a.parentRatePlanId = a._id;
    const self = validatePlanDependencies(
      {
        id: a._id.toString(),
        publicName: a.publicName,
        lifecycleStatus: "draft",
        parentRatePlanId: a._id.toString(),
        currency: "USD",
        applicableRoomTypeIds: [],
        appliesToEntireVilla: false,
        villaConfigurationId: null,
        pricingMode: "derived_percent",
      },
      [a]
    );
    expect(self.some((issue) => issue.code === "CIRCULAR_DEPENDENCY")).toBe(true);
  });

  it("evaluates stay, advance, weekday and window rules", () => {
    const restrictions = {
      ...defaultRestrictions(),
      minNights: 7,
      minAdvanceDays: 30,
      arrivalWeekdays: [1],
      departureWeekdays: [1],
      saleStartDate: "2026-01-01",
      saleEndDate: "2026-12-31",
      stayStartDate: "2026-06-01",
      stayEndDate: "2026-06-30",
    };
    expect(validateRestrictionConfig({ ...restrictions, minNights: 8, maxNights: 3 }, 30).length).toBeGreaterThan(0);
    const shortStay = evaluateRatePlanEligibility(restrictions, {
      checkIn: "2026-06-01",
      checkOut: "2026-06-04",
      bookingDate: "2026-04-01",
      globalMaxStayNights: 30,
      globalMinStayNights: 1,
    });
    expect(shortStay.eligible).toBe(false);
    expect(checkoutExclusiveNightCount("2026-06-01", "2026-06-04")).toBe(3);

    const early = evaluateRatePlanEligibility(
      { ...defaultRestrictions(), minAdvanceDays: 30 },
      {
        checkIn: "2026-06-20",
        checkOut: "2026-06-23",
        bookingDate: "2026-06-10",
        globalMaxStayNights: 30,
        globalMinStayNights: 1,
      }
    );
    expect(early.eligible).toBe(false);

    const weekday = evaluateRatePlanEligibility(
      { ...defaultRestrictions(), arrivalWeekdays: [1] },
      {
        checkIn: "2026-06-02",
        checkOut: "2026-06-05",
        bookingDate: "2026-05-01",
        globalMaxStayNights: 30,
        globalMinStayNights: 1,
      }
    );
    expect(weekday.eligible).toBe(false);
  });
});

describe("deposits and cancellation", () => {
  it("calculates deposits and rejects invalid payment combinations", () => {
    const deposit = calculateDepositPreview({
      policy: { ...defaultPaymentPolicy(), prepayment: "percent_deposit", depositPercentBps: 2000 },
      stayTotalMinor: 30000,
    });
    expect(deposit.requiredDepositMinor).toBe(6000);
    expect(deposit.remainingAmountMinor).toBe(24000);
    expect(
      validatePaymentPolicy({ ...defaultPaymentPolicy(), prepayment: "percent_deposit", depositPercentBps: 12000 }, "USD").length
    ).toBeGreaterThan(0);
  });

  it("validates cancellation windows", () => {
    const issues = validateCancellationPolicy(
      {
        ...defaultCancellationPolicy(),
        type: "partially_refundable",
        windows: [
          { daysBeforeArrival: -1, penaltyType: "percent", percentBps: 5000, amountMinor: null, currency: null },
          { daysBeforeArrival: 7, penaltyType: "percent", percentBps: 5000, amountMinor: null, currency: null },
          { daysBeforeArrival: 7, penaltyType: "full_stay", percentBps: null, amountMinor: null, currency: null },
        ],
        cutoffTime: "14:00",
      },
      "USD",
      { checkInTime: "14:00" }
    );
    expect(issues.length).toBeGreaterThan(0);
  });
});
