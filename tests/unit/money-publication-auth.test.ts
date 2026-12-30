import { describe, expect, it } from "vitest";
import { isAuthorizedAdmin } from "@/lib/auth/admin-authorization";
import { DomainError } from "@/lib/domain/errors";
import { convertMoney, legacyPriceToMinor, majorToMinor, money } from "@/lib/domain/money/money";
import { isRoomPubliclyVisible, resolveLifecycleStatus } from "@/lib/domain/rooms/publication";
import { assertValidTransition, canTransition } from "@/lib/domain/reservations/transitions";
import { diffAllocations } from "@/lib/services/inventory-allocation";
import { computeHoldExpiresAt } from "@/lib/services/pending-holds";
import { getDefaultBookingSettings } from "@/lib/services/booking-settings";

describe("money helpers", () => {
  it("converts legacy major units to minor integers", () => {
    expect(majorToMinor(95, "USD")).toBe(9500);
    expect(legacyPriceToMinor(95.5, "USD").amountMinor).toBe(9550);
  });

  it("requires explicit exchange rates", () => {
    expect(() => convertMoney(money(1000, "USD"), "LKR", null)).toThrow(DomainError);
  });
});

describe("publication eligibility", () => {
  it("keeps legacy visible rooms public", () => {
    expect(isRoomPubliclyVisible({ isAvailable: true, status: "active" })).toBe(true);
    expect(isRoomPubliclyVisible({ isAvailable: true })).toBe(true);
  });

  it("hides draft unpublished archived", () => {
    expect(isRoomPubliclyVisible({ lifecycleStatus: "draft", isAvailable: true, status: "active" })).toBe(false);
    expect(isRoomPubliclyVisible({ lifecycleStatus: "unpublished", isAvailable: true })).toBe(false);
    expect(isRoomPubliclyVisible({ lifecycleStatus: "archived", isAvailable: true })).toBe(false);
    expect(resolveLifecycleStatus({ isAvailable: false })).toBe("unpublished");
  });
});

describe("admin authorization", () => {
  it("rejects authenticated non-admins", () => {
    expect(isAuthorizedAdmin({ uid: "u1", claims: {} })).toBe(false);
  });

  it("accepts claim or allowlist", () => {
    expect(isAuthorizedAdmin({ uid: "u1", claims: { admin: true } })).toBe(true);
    expect(isAuthorizedAdmin({ uid: "u2", allowlist: ["u2"] })).toBe(true);
  });
});

describe("reservation transitions", () => {
  it("allows pending to confirmed and rejects invalid", () => {
    expect(canTransition("pending", "confirmed")).toBe(true);
    expect(() => assertValidTransition("cancelled", "confirmed")).toThrow(DomainError);
  });
});

describe("allocation diff KEEP/ACQUIRE/RELEASE", () => {
  it("computes overlapping modification correctly", () => {
    const existing = [
      { unitId: "101", dateKey: "2026-12-23", roomTypeId: "t1" },
      { unitId: "101", dateKey: "2026-12-24", roomTypeId: "t1" },
      { unitId: "101", dateKey: "2026-12-25", roomTypeId: "t1" },
    ];
    const requested = [
      { unitId: "101", dateKey: "2026-12-24", roomTypeId: "t1" },
      { unitId: "101", dateKey: "2026-12-25", roomTypeId: "t1" },
      { unitId: "101", dateKey: "2026-12-26", roomTypeId: "t1" },
    ];
    const diff = diffAllocations(existing, requested);
    expect(diff.KEEP.map((n) => n.dateKey).sort()).toEqual(["2026-12-24", "2026-12-25"]);
    expect(diff.ACQUIRE.map((n) => n.dateKey)).toEqual(["2026-12-26"]);
    expect(diff.RELEASE.map((n) => n.dateKey)).toEqual(["2026-12-23"]);
  });
});

describe("pending hold expiry computation", () => {
  it("preserves non-expiring legacy behavior", () => {
    expect(computeHoldExpiresAt(new Date(), null, true, false)).toBeUndefined();
    expect(computeHoldExpiresAt(new Date(), 48, true, false)).toBeUndefined();
  });

  it("computes expiry when enabled", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const expires = computeHoldExpiresAt(now, 24, true, true);
    expect(expires?.toISOString()).toBe("2026-01-02T00:00:00.000Z");
  });
});

describe("booking settings defaults", () => {
  it("uses legacy-compatible defaults", () => {
    const settings = getDefaultBookingSettings();
    expect(settings.confirmationMode).toBe("manual");
    expect(settings.pendingHoldEnabled).toBe(true);
    expect(settings.pendingHoldDurationHours).toBeNull();
    expect(settings.autoExpirePending).toBe(false);
    expect(settings.entireVillaEnabled).toBe(false);
    expect(settings.maxStayNights).toBe(30);
    expect(settings.baseCurrency).toBe("USD");
    expect(settings.supportedCurrencies).toEqual(["USD", "LKR"]);
    expect(settings.taxPercent).toBeNull();
    expect(settings.exchangeRates).toEqual([]);
  });
});
