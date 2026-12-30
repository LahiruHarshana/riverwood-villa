import type { Db } from "mongodb";
import { dateKey, propertyLocalDateKey, DEFAULT_PROPERTY_TIMEZONE } from "@/lib/services/stay-dates";

export type DashboardReservationRow = {
  id: string;
  bookingReference?: string;
  currency?: string;
  guestName: string;
  roomName: string;
  guests: number;
  checkIn: string;
  checkOut: string;
  status: string;
  total: number;
  createdAt: string;
};

export type DashboardMetrics = {
  totalReservations: number;
  pendingRequests: number;
  confirmedReservations: number;
  todaysArrivals: number;
  todaysDepartures: number;
  activeRoomListings: number;
};

export type DashboardSummary = {
  propertyDate: string;
  propertyTimezone: string;
  metrics: DashboardMetrics;
  operations: {
    arrivals: DashboardReservationRow[];
    departures: DashboardReservationRow[];
    pending: DashboardReservationRow[];
  };
  recentReservations: DashboardReservationRow[];
  actionRequired: {
    pendingReview: number;
    confirmedArrivalsNext7Days: number;
  };
  analytics: {
    viewsToday: number;
    viewsDate: string;
  };
};

type BookingDoc = {
  _id: { toString(): string };
  guestName?: string;
  roomName?: string;
  guests?: number;
  checkIn?: Date;
  checkOut?: Date;
  status?: string;
  total?: number;
  currency?: string;
  bookingReference?: string;
  createdAt?: Date;
};

function serializeRow(doc: BookingDoc): DashboardReservationRow {
  const checkIn = doc.checkIn instanceof Date ? doc.checkIn : new Date(0);
  const checkOut = doc.checkOut instanceof Date ? doc.checkOut : new Date(0);
  const createdAt = doc.createdAt instanceof Date ? doc.createdAt : new Date(0);

  return {
    id: doc._id.toString(),
    guestName: doc.guestName || "Guest",
    roomName: doc.roomName || "Room",
    guests: Number(doc.guests ?? 1),
    checkIn: checkIn.toISOString(),
    checkOut: checkOut.toISOString(),
    status: doc.status || "pending",
    total: Number(doc.total ?? 0),
    currency: doc.currency || process.env.NEXT_PUBLIC_BOOKING_CURRENCY || "USD",
    bookingReference: doc.bookingReference,
    createdAt: createdAt.toISOString(),
  };
}

export function resolveBookingStayKey(checkIn: Date): string {
  return dateKey(checkIn);
}

export function resolveBookingDepartureKey(checkOut: Date): string {
  return dateKey(checkOut);
}

export function computeDashboardMetrics(input: {
  bookings: Array<{
    status: string;
    checkIn: Date;
    checkOut: Date;
  }>;
  activeRoomListings: number;
  propertyDate: string;
}): DashboardMetrics {
  const { bookings, activeRoomListings, propertyDate } = input;

  let pendingRequests = 0;
  let confirmedReservations = 0;
  let todaysArrivals = 0;
  let todaysDepartures = 0;

  for (const booking of bookings) {
    if (booking.status === "pending") pendingRequests += 1;
    if (booking.status === "confirmed") {
      confirmedReservations += 1;
      if (resolveBookingStayKey(booking.checkIn) === propertyDate) todaysArrivals += 1;
      if (resolveBookingDepartureKey(booking.checkOut) === propertyDate) todaysDepartures += 1;
    }
  }

  return {
    totalReservations: bookings.length,
    pendingRequests,
    confirmedReservations,
    todaysArrivals,
    todaysDepartures,
    activeRoomListings,
  };
}

export function filterOperationsLists(
  bookings: DashboardReservationRow[],
  propertyDate: string
): DashboardSummary["operations"] {
  const arrivals = bookings.filter(
    (b) => b.status === "confirmed" && resolveBookingStayKey(new Date(b.checkIn)) === propertyDate
  );
  const departures = bookings.filter(
    (b) => b.status === "confirmed" && resolveBookingDepartureKey(new Date(b.checkOut)) === propertyDate
  );
  const pending = bookings.filter((b) => b.status === "pending");

  return {
    arrivals: arrivals.slice(0, 8),
    departures: departures.slice(0, 8),
    pending: pending.slice(0, 8),
  };
}

export async function buildDashboardSummary(
  db: Db,
  options: { now?: Date; timeZone?: string; roomsCollection?: string } = {}
): Promise<DashboardSummary> {
  const now = options.now ?? new Date();
  const timeZone = options.timeZone ?? DEFAULT_PROPERTY_TIMEZONE;
  const propertyDate = propertyLocalDateKey(now, timeZone);
  const roomsCollection = options.roomsCollection || process.env.MONGODB_ROOMS_COLLECTION || "rooms";

  const bookingDocs = await db
    .collection<BookingDoc>("bookings")
    .find({})
    .sort({ createdAt: -1 })
    .toArray();

  const activeRoomListings = await db.collection(roomsCollection).countDocuments({
    isAvailable: { $ne: false },
  });

  const serialized = bookingDocs.map(serializeRow);

  const metrics = computeDashboardMetrics({
    bookings: bookingDocs.map((b) => ({
      status: b.status || "pending",
      checkIn: b.checkIn instanceof Date ? b.checkIn : new Date(0),
      checkOut: b.checkOut instanceof Date ? b.checkOut : new Date(0),
    })),
    activeRoomListings,
    propertyDate,
  });

  const operations = filterOperationsLists(serialized, propertyDate);

  const confirmedArrivalsNext7Days = bookingDocs.filter((b) => {
    if (b.status !== "confirmed" || !(b.checkIn instanceof Date)) return false;
    const key = resolveBookingStayKey(b.checkIn);
    const start = propertyDate;
    const endDate = new Date(parseStayDateCompat(start));
    endDate.setUTCDate(endDate.getUTCDate() + 7);
    const endKey = dateKey(endDate);
    return key >= start && key <= endKey;
  }).length;

  const analyticsDoc = await db.collection("analytics").findOne({ date: propertyDate });
  const viewsToday = Number(analyticsDoc?.count ?? 0);

  return {
    propertyDate,
    propertyTimezone: timeZone,
    metrics,
    operations,
    recentReservations: serialized.slice(0, 10),
    actionRequired: {
      pendingReview: metrics.pendingRequests,
      confirmedArrivalsNext7Days,
    },
    analytics: {
      viewsToday,
      viewsDate: propertyDate,
    },
  };
}

function parseStayDateCompat(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}