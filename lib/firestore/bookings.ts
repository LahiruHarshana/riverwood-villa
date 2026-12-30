export type BookingStatus =
  | "pending"
  | "confirmed"
  | "declined"
  | "expired"
  | "cancelled"
  | "checked_in"
  | "checked_out"
  | "no_show";

export type Booking = {
  id: string;
  bookingReference?: string;
  currency?: string;
  roomId: string;
  roomName: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  checkIn: Date;
  checkOut: Date;
  guests: number;
  specialRequests: string;
  status: BookingStatus;
  whatsappSent: boolean;
  total?: number;
  createdAt: Date;
};

export type BookingFormData = Omit<Booking, "id" | "createdAt" | "status" | "whatsappSent">;

type BookingPayload = Omit<Booking, "checkIn" | "checkOut" | "createdAt"> & {
  checkIn: string;
  checkOut: string;
  createdAt: string;
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

function toBooking(booking: BookingPayload): Booking {
  return {
    ...booking,
    checkIn: new Date(booking.checkIn),
    checkOut: new Date(booking.checkOut),
    createdAt: new Date(booking.createdAt),
  };
}

export type BookingQueryFilters = {
  status?: string;
  roomId?: string;
  q?: string;
  view?: string;
  checkInFrom?: string;
  checkInTo?: string;
};

export async function getBookings(
  filters?: BookingQueryFilters,
  init?: RequestInit
): Promise<Booking[]> {
  const params = new URLSearchParams();

  if (filters?.status && filters.status !== "all") params.set("status", filters.status);
  if (filters?.roomId) params.set("roomId", filters.roomId);
  if (filters?.q) params.set("q", filters.q);
  if (filters?.view) params.set("view", filters.view);
  if (filters?.checkInFrom) params.set("checkInFrom", filters.checkInFrom);
  if (filters?.checkInTo) params.set("checkInTo", filters.checkInTo);

  const query = params.toString();
  const data = await requestJson<{ bookings: BookingPayload[] }>(
    `/api/admin/bookings${query ? `?${query}` : ""}`,
    init
  );

  return data.bookings.map(toBooking);
}

export async function getBookingById(id: string): Promise<Booking | null> {
  const response = await fetch(`/api/admin/bookings/${id}`, { cache: "no-store" });

  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);

  const data = (await response.json()) as { booking: BookingPayload };
  return toBooking(data.booking);
}

export async function createBooking(data: BookingFormData): Promise<string> {
  const result = await requestJson<{ bookingId: string }>("/api/bookings", {
    method: "POST",
    body: JSON.stringify({
      ...data,
      checkIn: data.checkIn.toISOString(),
      checkOut: data.checkOut.toISOString(),
    }),
  });

  return result.bookingId;
}

export async function updateBookingStatus(id: string, status: "confirmed" | "cancelled"): Promise<void> {
  await requestJson(`/api/admin/bookings/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export async function deleteBooking(id: string): Promise<void> {
  await requestJson(`/api/admin/bookings/${id}`, {
    method: "DELETE",
  });
}

export async function getBookingsByDateRange(start: Date, end: Date): Promise<Booking[]> {
  const bookings = await getBookings();
  return bookings.filter((booking) => booking.checkIn >= start && booking.checkIn <= end);
}
