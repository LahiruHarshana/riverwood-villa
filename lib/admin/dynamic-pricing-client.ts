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

export async function fetchSeasonalRates(query: Record<string, string> = {}) {
  const params = new URLSearchParams(query);
  return parseResponse(await fetch(`/api/admin/seasonal-rates?${params.toString()}`, { cache: "no-store" }));
}

export async function fetchSeasonalRate(id: string) {
  return parseResponse(await fetch(`/api/admin/seasonal-rates/${id}`, { cache: "no-store" }));
}

export async function saveSeasonalRate(payload: unknown, id?: string) {
  return parseResponse(
    await fetch(id ? `/api/admin/seasonal-rates/${id}` : "/api/admin/seasonal-rates", {
      method: id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function fetchDailyOverrides(query: Record<string, string> = {}) {
  const params = new URLSearchParams(query);
  return parseResponse(await fetch(`/api/admin/daily-overrides?${params.toString()}`, { cache: "no-store" }));
}

export async function saveDailyOverride(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/daily-overrides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function removeDailyOverride(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/daily-overrides", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function fetchWeekendPricing() {
  return parseResponse(await fetch("/api/admin/weekend-pricing", { cache: "no-store" }));
}

export async function saveWeekendPricing(payload: unknown) {
  return parseResponse(
    await fetch("/api/admin/weekend-pricing", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function fetchOccupancyRules(query: Record<string, string> = {}) {
  const params = new URLSearchParams(query);
  return parseResponse(await fetch(`/api/admin/occupancy-pricing?${params.toString()}`, { cache: "no-store" }));
}

export async function fetchOccupancyRule(id: string) {
  return parseResponse(await fetch(`/api/admin/occupancy-pricing/${id}`, { cache: "no-store" }));
}

export async function saveOccupancyRule(payload: unknown, id?: string) {
  return parseResponse(
    await fetch(id ? `/api/admin/occupancy-pricing/${id}` : "/api/admin/occupancy-pricing", {
      method: id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}
