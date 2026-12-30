import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import {
  isLegacySingleRoomBooking,
  outstandingBalanceOf,
  paymentStatusOf,
  syntheticLegacyItem,
} from "@/lib/domain/reservations/compatibility";
import { parseReservationListQuery } from "@/lib/domain/reservations/list-query";
import { assertValidTransition, canTransition } from "@/lib/domain/reservations/transitions";
import { DomainError } from "@/lib/domain/errors";

describe("reservation domain", () => {
  it("allows documented lifecycle transitions and rejects invalid ones", () => {
    expect(canTransition("pending", "confirmed")).toBe(true);
    expect(canTransition("confirmed", "checked_in")).toBe(true);
    expect(canTransition("checked_in", "checked_out")).toBe(true);
    expect(canTransition("confirmed", "no_show")).toBe(true);
    expect(() => assertValidTransition("cancelled", "confirmed")).toThrow(DomainError);
    expect(() => assertValidTransition("pending", "checked_in")).toThrow(DomainError);
  });

  it("does not invent payment status or balance for legacy bookings", () => {
    expect(paymentStatusOf({ _id: new ObjectId() }, [])).toBeNull();
    expect(outstandingBalanceOf({ total: 240, payments: [] })).toBeNull();
  });

  it("synthesizes a legacy reservation item without inventing unit assignments", () => {
    const booking = {
      _id: new ObjectId(),
      roomId: "room-1",
      roomName: "Deluxe Double Room",
      guests: 2,
    };
    const item = syntheticLegacyItem(booking);
    expect(item.synthetic).toBe(true);
    expect(item.assignedUnitIds).toEqual([]);
    expect(item.roomTypeName).toBe("Deluxe Double Room");
    expect(isLegacySingleRoomBooking(booking, [])).toBe(true);
  });

  it("parses list filters, sorting and bounded pagination", () => {
    const query = parseReservationListQuery(
      new URLSearchParams("status=pending&q=RW-1&sort=checkIn&order=asc&page=2&pageSize=10&arrivalFrom=2026-08-10"),
      { paginate: true }
    );
    expect(query.status).toBe("pending");
    expect(query.sort).toBe("checkIn");
    expect(query.page).toBe(2);
    expect(query.pageSize).toBe(10);
    expect(query.arrivalFrom).toBe("2026-08-10");
  });
});
