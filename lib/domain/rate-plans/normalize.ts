import { DomainError } from "@/lib/domain/errors";
import { RATE_PLAN_LIMITS } from "@/lib/domain/rate-plans/types";

export function normalizeRatePlanCode(code: string): string {
  const normalized = code.trim().toUpperCase().replace(/\s+/g, "_");
  if (!normalized) {
    throw new DomainError("VALIDATION_ERROR", "Rate plan code is required.");
  }
  if (normalized.length > RATE_PLAN_LIMITS.maxCodeLength) {
    throw new DomainError("VALIDATION_ERROR", "Rate plan code is too long.");
  }
  if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(normalized)) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Rate plan code may contain only letters, numbers, hyphens and underscores."
    );
  }
  return normalized;
}

export function slugCodeFromName(name: string): string {
  const raw = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, RATE_PLAN_LIMITS.maxCodeLength);
  return raw || "RATE_PLAN";
}
