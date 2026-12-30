import { ReservationRequestError } from "@/lib/admin/reservation-client";

async function parseResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ReservationRequestError(
      typeof data.error === "string" ? data.error : "Request failed.",
      response.status,
      data.code,
      data.details
    );
  }
  return data;
}

export async function fetchReservationTimeline(query: Record<string, string | undefined> = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  return parseResponse(await fetch(`/api/admin/reservations/calendar?${params.toString()}`, { cache: "no-store" }));
}
