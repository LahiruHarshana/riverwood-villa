export class RatePlanRequestError extends Error {
  code?: string;
  details?: unknown;
  status: number;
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
    throw new RatePlanRequestError(
      typeof data.error === "string" ? data.error : "Request failed.",
      response.status,
      data.code,
      data.details
    );
  }
  return data;
}

export async function fetchRatePlans(query: Record<string, string> = {}) {
  const params = new URLSearchParams(query);
  const response = await fetch(`/api/admin/rate-plans?${params.toString()}`, { cache: "no-store" });
  return parseResponse(response);
}

export async function fetchRatePlan(id: string) {
  const response = await fetch(`/api/admin/rate-plans/${id}`, { cache: "no-store" });
  return parseResponse(response);
}

export async function fetchRatePlanCatalog() {
  const response = await fetch("/api/admin/rate-plans/catalog", { cache: "no-store" });
  return parseResponse(response);
}

export async function createRatePlanRequest(payload: unknown) {
  const response = await fetch("/api/admin/rate-plans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse(response);
}

export async function updateRatePlanRequest(id: string, payload: unknown) {
  const response = await fetch(`/api/admin/rate-plans/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse(response);
}

export async function ratePlanAction(id: string, action: string, version?: number) {
  const response = await fetch(`/api/admin/rate-plans/${id}/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version }),
  });
  return parseResponse(response);
}

export async function previewPricingRequest(payload: unknown) {
  const response = await fetch("/api/admin/pricing/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse(response);
}

export async function setVillaBasePriceRequest(payload: unknown) {
  const response = await fetch("/api/admin/rate-plans/villa-price", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse(response);
}
