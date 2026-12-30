import { describe, expect, it } from "vitest";
import {
  computeDashboardMetrics,
  filterOperationsLists,
  resolveBookingStayKey,
} from "@/lib/services/dashboard-summary";

describe("dashboard summary metrics", () => {
  const propertyDate = "2026-04-10";

  it("counts confirmed arrivals and departures only on property date", () => {
    const metrics = computeDashboardMetrics({
      activeRoomListings: 4,
      propertyDate,
      bookings: [
        {
          status: "confirmed",
          checkIn: new Date(Date.UTC(2026, 3, 10)),
          checkOut: new Date(Date.UTC(2026, 3, 12)),
        },
        {
          status: "confirmed",
          checkIn: new Date(Date.UTC(2026, 3, 8)),
          checkOut: new Date(Date.UTC(2026, 3, 10)),
        },
        {
          status: "pending",
          checkIn: new Date(Date.UTC(2026, 3, 10)),
          checkOut: new Date(Date.UTC(2026, 3, 11)),
        },
      ],
    });

    expect(metrics.todaysArrivals).toBe(1);
    expect(metrics.todaysDepartures).toBe(1);
    expect(metrics.pendingRequests).toBe(1);
    expect(metrics.activeRoomListings).toBe(4);
  });

  it("excludes pending stays from arrivals operations tabs", () => {
    const operations = filterOperationsLists(
      [
        {
          id: "1",
          guestName: "A",
          roomName: "Suite",
          guests: 2,
          checkIn: "2026-04-10T00:00:00.000Z",
          checkOut: "2026-04-12T00:00:00.000Z",
          status: "pending",
          total: 100,
          createdAt: "2026-04-01T00:00:00.000Z",
        },
        {
          id: "2",
          guestName: "B",
          roomName: "Suite",
          guests: 2,
          checkIn: "2026-04-10T00:00:00.000Z",
          checkOut: "2026-04-12T00:00:00.000Z",
          status: "confirmed",
          total: 120,
          createdAt: "2026-04-01T00:00:00.000Z",
        },
      ],
      propertyDate
    );

    expect(operations.arrivals).toHaveLength(1);
    expect(operations.arrivals[0].id).toBe("2");
    expect(operations.pending).toHaveLength(1);
  });

  it("uses UTC date keys for stay matching", () => {
    expect(resolveBookingStayKey(new Date(Date.UTC(2026, 3, 10)))).toBe("2026-04-10");
  });
});