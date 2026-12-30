import type { Booking } from "@/lib/firestore/bookings";
import { bookingDateKey } from "@/lib/admin/format";

export type ReservationListFilters = {
  status?: string;
  view?: string;
  q?: string;
  roomId?: string;
  source?: string;
  checkInFrom?: string;
  checkInTo?: string;
  arrivalFrom?: string;
  arrivalTo?: string;
  departureFrom?: string;
  departureTo?: string;
  sort?: string;
  order?: string;
  page?: string;
  pageSize?: string;
  propertyDate?: string;
};

export function parseReservationListFilters(params: URLSearchParams): ReservationListFilters {
  return {
    status: params.get("status") || undefined,
    view: params.get("view") || undefined,
    q: params.get("q") || undefined,
    roomId: params.get("roomId") || undefined,
    source: params.get("source") || undefined,
    checkInFrom: params.get("checkInFrom") || undefined,
    checkInTo: params.get("checkInTo") || undefined,
    arrivalFrom: params.get("arrivalFrom") || params.get("checkInFrom") || undefined,
    arrivalTo: params.get("arrivalTo") || params.get("checkInTo") || undefined,
    departureFrom: params.get("departureFrom") || undefined,
    departureTo: params.get("departureTo") || undefined,
    sort: params.get("sort") || undefined,
    order: params.get("order") || undefined,
    page: params.get("page") || undefined,
    pageSize: params.get("pageSize") || undefined,
  };
}

export function filtersToSearchParams(filters: ReservationListFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== "all") params.set("status", filters.status);
  if (filters.view) params.set("view", filters.view);
  if (filters.q) params.set("q", filters.q);
  if (filters.roomId) params.set("roomId", filters.roomId);
  if (filters.source) params.set("source", filters.source);
  if (filters.arrivalFrom) params.set("arrivalFrom", filters.arrivalFrom);
  if (filters.arrivalTo) params.set("arrivalTo", filters.arrivalTo);
  if (filters.departureFrom) params.set("departureFrom", filters.departureFrom);
  if (filters.departureTo) params.set("departureTo", filters.departureTo);
  if (filters.checkInFrom) params.set("checkInFrom", filters.checkInFrom);
  if (filters.checkInTo) params.set("checkInTo", filters.checkInTo);
  if (filters.sort) params.set("sort", filters.sort);
  if (filters.order) params.set("order", filters.order);
  if (filters.page && filters.page !== "1") params.set("page", filters.page);
  if (filters.pageSize) params.set("pageSize", filters.pageSize);
  return params;
}

export function applyReservationListFilters(
  bookings: Booking[],
  filters: ReservationListFilters,
  propertyDate: string
): Booking[] {
  const status = filters.status && filters.status !== "all" ? filters.status : undefined;
  const query = filters.q?.trim().toLowerCase();

  return bookings.filter((booking) => {
    if (status && booking.status !== status) return false;

    if (filters.view === "arrivals_today") {
      if (booking.status !== "confirmed") return false;
      if (bookingDateKey(booking, "checkIn") !== propertyDate) return false;
    }

    if (filters.view === "departures_today") {
      if (booking.status !== "confirmed") return false;
      if (bookingDateKey(booking, "checkOut") !== propertyDate) return false;
    }

    if (filters.view === "upcoming_arrivals") {
      if (booking.status !== "confirmed") return false;
      if (bookingDateKey(booking, "checkIn") < propertyDate) return false;
    }

    if (filters.roomId && booking.roomId !== filters.roomId) return false;

    const checkInKey = bookingDateKey(booking, "checkIn");
    if (filters.checkInFrom && checkInKey < filters.checkInFrom) return false;
    if (filters.checkInTo && checkInKey > filters.checkInTo) return false;

    if (query) {
      const haystack = [
        booking.guestName,
        booking.roomName,
        booking.guestEmail,
        booking.guestPhone,
        booking.bookingReference,
        booking.id,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}