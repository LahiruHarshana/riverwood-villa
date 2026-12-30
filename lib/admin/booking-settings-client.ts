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

export async function fetchBookingSettings() {
  return parseResponse(await fetch("/api/admin/settings/booking", { cache: "no-store" }));
}

export async function saveBookingSettingsRequest(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/settings/booking", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function previewBookingSettingsRequest(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/settings/booking/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function fetchBookingSettingsHistory() {
  return parseResponse(await fetch("/api/admin/settings/booking/history", { cache: "no-store" }));
}
