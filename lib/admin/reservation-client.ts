export class ReservationRequestError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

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

export async function fetchReservations(query: Record<string, string | undefined> = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  return parseResponse(await fetch(`/api/admin/reservations?${params.toString()}`, { cache: "no-store" }));
}

export async function fetchReservationDetail(id: string) {
  return parseResponse(await fetch(`/api/admin/reservations/${id}`, { cache: "no-store" }));
}

export async function transitionReservation(id: string, payload: unknown) {
  return parseResponse(
    await fetch(`/api/admin/reservations/${id}/transition`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function updateReservationGuest(id: string, payload: unknown) {
  return parseResponse(
    await fetch(`/api/admin/reservations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function appendReservationNote(id: string, payload: unknown) {
  return parseResponse(
    await fetch(`/api/admin/reservations/${id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function previewReservationModification(id: string, payload: unknown) {
  return parseResponse(
    await fetch(`/api/admin/reservations/${id}/modify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(payload as object), preview: true }),
    })
  );
}

export async function applyReservationModification(id: string, payload: unknown) {
  return parseResponse(
    await fetch(`/api/admin/reservations/${id}/modify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function fetchManualBookingCatalog() {
  return parseResponse(await fetch("/api/admin/reservations/catalog", { cache: "no-store" }));
}

export async function previewManualBooking(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/reservations/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function createManualBooking(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/reservations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function recordReservationPayment(id: string, payload: unknown) {
  return parseResponse(
    await fetch(`/api/admin/reservations/${id}/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function reverseReservationPayment(id: string, paymentId: string, payload: unknown) {
  return parseResponse(
    await fetch(`/api/admin/reservations/${id}/payments/${paymentId}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function retryReservationNotification(notificationId: string, payload: unknown) {
  return parseResponse(
    await fetch(`/api/admin/notifications/${notificationId}/retry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}
