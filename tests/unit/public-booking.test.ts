import { describe, expect, it } from "vitest";
import { isPublicBookingV2Enabled, isPublicRatePlanSalesEnabled } from "@/lib/config/public-booking-mode";
import {
  describeOccupancyPolicy,
  occupancyCapacityCount,
  resolvePublicOccupancy,
  roomFitsOccupancy,
} from "@/lib/domain/public-booking/occupancy";
import {
  fingerprintPublicQuote,
  isRatePlanPubliclySellable,
  normalizePublicPaymentMethod,
} from "@/lib/domain/public-booking/quote";
import { LEGACY_BOOKING_SETTINGS_DEFAULTS } from "@/lib/domain/settings/types";
import { isLegacyPublicBookingBody } from "@/lib/validation/public-booking";
import { enumerateNightKeys, parseStayDate } from "@/lib/services/stay-dates";

const settings = {
  ...LEGACY_BOOKING_SETTINGS_DEFAULTS,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("public booking domain", () => {
  it("keeps the public booking and rate-plan sales gates off by default", () => {
    const previousBooking = process.env.PUBLIC_BOOKING_V2;
    const previousPlans = process.env.PUBLIC_RATE_PLANS;
    delete process.env.PUBLIC_BOOKING_V2;
    delete process.env.PUBLIC_RATE_PLANS;
    expect(isPublicBookingV2Enabled()).toBe(false);
    expect(isPublicRatePlanSalesEnabled()).toBe(false);
    process.env.PUBLIC_BOOKING_V2 = previousBooking;
    process.env.PUBLIC_RATE_PLANS = previousPlans;
  });

  it("treats checkout as exclusive and preserves legacy occupancy totals", () => {
    const nights = enumerateNightKeys(parseStayDate("2026-11-10"), parseStayDate("2026-11-12"));
    expect(nights).toEqual(["2026-11-10", "2026-11-11"]);
    expect(resolvePublicOccupancy({ guests: 3 })).toEqual({ adults: 3, children: 0, infants: 0, guests: 3 });
    expect(resolvePublicOccupancy({ adults: 2, children: 1 })).toEqual({
      adults: 2,
      children: 1,
      infants: 0,
      guests: 3,
    });
  });

  it("counts children toward capacity until a separate child rule is configured", () => {
    const occupancy = resolvePublicOccupancy({ adults: 2, children: 2 });
    expect(occupancyCapacityCount(occupancy, settings)).toBe(4);
    expect(roomFitsOccupancy({ maxGuests: 3 }, occupancy, settings).ok).toBe(false);
    expect(describeOccupancyPolicy(occupancy, settings).some((notice) => notice.code === "CHILD_AGES_UNCONFIGURED")).toBe(true);
  });

  it("sells a rate plan only when public sales and public booking are both enabled", () => {
    expect(
      isRatePlanPubliclySellable({
        lifecycleStatus: "active",
        publicBookingEnabled: false,
        publicRatePlanSalesEnabled: true,
      })
    ).toBe(false);
    expect(
      isRatePlanPubliclySellable({
        lifecycleStatus: "active",
        publicBookingEnabled: true,
        publicRatePlanSalesEnabled: false,
      })
    ).toBe(false);
    expect(
      isRatePlanPubliclySellable({
        lifecycleStatus: "active",
        publicBookingEnabled: true,
        publicRatePlanSalesEnabled: true,
      })
    ).toBe(true);
  });

  it("changes the quote fingerprint when the total or inventory authority changes", () => {
    const base = {
      checkIn: "2026-11-10",
      checkOut: "2026-11-12",
      adults: 2,
      children: 0,
      infants: 0,
      bookingMode: "rooms" as const,
      roomId: "room-1",
      quantity: 1,
      ratePlanId: null,
      currency: "USD",
      totalMinor: 20000,
      settingsVersion: 0,
      inventoryAuthority: "roomBlocks" as const,
      nightly: [
        { dateKey: "2026-11-10", amountMinor: 10000 },
        { dateKey: "2026-11-11", amountMinor: 10000 },
      ],
    };
    expect(fingerprintPublicQuote(base)).not.toBe(fingerprintPublicQuote({ ...base, totalMinor: 24000 }));
    expect(fingerprintPublicQuote(base)).not.toBe(
      fingerprintPublicQuote({ ...base, inventoryAuthority: "inventoryNights" })
    );
  });

  it("recognizes the legacy single-room booking body", () => {
    expect(
      isLegacyPublicBookingBody({
        roomId: "abc",
        guestName: "Ada",
        guestEmail: "ada@example.test",
        guestPhone: "123",
        checkIn: "2026-11-10",
        checkOut: "2026-11-12",
        guests: 2,
      })
    ).toBe(true);
    expect(isLegacyPublicBookingBody({ roomId: "abc", quoteId: "q1" })).toBe(false);
    expect(normalizePublicPaymentMethod("pay_at_property")).toBe("pay_at_hotel");
  });
});
