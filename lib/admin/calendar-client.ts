import { RatePlanRequestError } from "@/lib/admin/rate-plan-client";

async function parseResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new RatePlanRequestError(
      typeof data.error === "string" ? data.error : "Request failed.",
      response.status,
      data.code,
      data.details
    );
  }
  return data;
}

export async function fetchCalendar(query: Record<string, string> = {}) {
  const params = new URLSearchParams(query);
  return parseResponse(await fetch(`/api/admin/rates/calendar?${params.toString()}`, { cache: "no-store" }));
}

export async function previewCalendarCell(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/rates/calendar/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function saveCalendarOverride(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/rates/calendar/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(payload as object), action: "save" }),
    })
  );
}

export async function removeCalendarOverride(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/rates/calendar/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(payload as object), action: "remove" }),
    })
  );
}

export async function previewBulkRates(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/rates/calendar/bulk-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function applyBulkRates(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/rates/calendar/bulk-apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function fetchRestrictions(query: Record<string, string> = {}) {
  const params = new URLSearchParams(query);
  return parseResponse(await fetch(`/api/admin/rates/restrictions?${params.toString()}`, { cache: "no-store" }));
}

export async function saveRestriction(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/rates/restrictions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function fetchCalendarHistory() {
  return parseResponse(await fetch("/api/admin/rates/calendar/history?limit=40", { cache: "no-store" }));
}
