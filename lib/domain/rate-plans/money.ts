import { DomainError } from "@/lib/domain/errors";
import { assertCurrency, convertMoney, majorToMinor, money } from "@/lib/domain/money/money";
import type { ExchangeRateSnapshot, MoneyMinor, SupportedCurrency } from "@/lib/domain/money/types";
import { RATE_PLAN_LIMITS } from "@/lib/domain/rate-plans/types";
import type { AdjustmentDirection } from "@/lib/domain/rate-plans/types";

/**
 * Rounding policy (Phase 07A):
 * - All new rate calculations use integer minor units.
 * - Percentage adjustments use integer basis points (100 bps = 1%).
 * - Each nightly percentage adjustment is rounded half-up to the nearest minor unit
 *   before stay totals are summed.
 * - Stay totals are the exact sum of nightly minor amounts. No floating-point accumulation.
 * - Legacy room `pricePerNight` major units are converted at the domain boundary with half-up rounding.
 */
export const RATE_PLAN_ROUNDING_POLICY =
  "Half-up to the nearest minor unit after each nightly percentage adjustment; stay totals sum nightly minor amounts.";

export function assertSafeMinor(amountMinor: number, label = "amount"): number {
  if (!Number.isInteger(amountMinor)) {
    throw new DomainError("VALIDATION_ERROR", `${label} must be an integer minor-unit amount.`);
  }
  if (!Number.isSafeInteger(amountMinor)) {
    throw new DomainError("VALIDATION_ERROR", `${label} is outside the safe integer range.`);
  }
  if (Math.abs(amountMinor) > RATE_PLAN_LIMITS.maxMinor) {
    throw new DomainError("VALIDATION_ERROR", `${label} exceeds the supported monetary range.`);
  }
  return amountMinor;
}

export function assertPositiveNightlyMinor(amountMinor: number, label = "Nightly price"): number {
  assertSafeMinor(amountMinor, label);
  if (amountMinor < RATE_PLAN_LIMITS.minPositiveMinor) {
    throw new DomainError(
      "INVALID_ADJUSTMENT",
      `${label} must be greater than zero. Invalid calculations are not clamped to zero.`
    );
  }
  return amountMinor;
}

export function parseMajorAmountToMinor(amount: number, currency: SupportedCurrency): number {
  assertCurrency(currency);
  if (!Number.isFinite(amount)) {
    throw new DomainError("VALIDATION_ERROR", "Amount must be a finite number.");
  }
  const minor = majorToMinor(amount, currency);
  return assertSafeMinor(minor, "Converted amount");
}

export function percentToBps(percent: number): number {
  if (!Number.isFinite(percent)) {
    throw new DomainError("VALIDATION_ERROR", "Percentage must be a finite number.");
  }
  const bps = Math.round(percent * 100);
  if (!Number.isInteger(bps) || bps < 0 || bps > RATE_PLAN_LIMITS.maxPercentBps) {
    throw new DomainError("VALIDATION_ERROR", "Percentage is outside the supported range.");
  }
  return bps;
}

export function bpsToPercent(bps: number): number {
  return bps / 100;
}

/** Half-up percentage of a minor amount using integer basis points. */
export function percentOfMinor(amountMinor: number, bps: number): number {
  assertSafeMinor(amountMinor, "Base amount");
  if (!Number.isInteger(bps) || bps < 0) {
    throw new DomainError("VALIDATION_ERROR", "Basis points must be a non-negative integer.");
  }
  const product = amountMinor * bps;
  if (!Number.isSafeInteger(product) && Math.abs(product) > Number.MAX_SAFE_INTEGER) {
    throw new DomainError("VALIDATION_ERROR", "Percentage calculation exceeds the safe integer range.");
  }
  return Math.round(product / 10_000);
}

export function applyPercentAdjustment(
  parentMinor: number,
  bps: number,
  direction: AdjustmentDirection
): number {
  assertPositiveNightlyMinor(parentMinor, "Parent nightly price");
  if (!Number.isInteger(bps) || bps <= 0) {
    throw new DomainError("INVALID_ADJUSTMENT", "Percentage adjustment must be greater than zero.");
  }
  const delta = percentOfMinor(parentMinor, bps);
  const next = direction === "increase" ? parentMinor + delta : parentMinor - delta;
  return assertPositiveNightlyMinor(next, "Derived nightly price");
}

export function applyFixedAdjustment(
  parentMinor: number,
  amountMinor: number,
  direction: AdjustmentDirection,
  parentCurrency: SupportedCurrency,
  adjustmentCurrency: SupportedCurrency
): number {
  assertPositiveNightlyMinor(parentMinor, "Parent nightly price");
  assertPositiveNightlyMinor(amountMinor, "Fixed adjustment");
  if (parentCurrency !== adjustmentCurrency) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `Fixed adjustment currency ${adjustmentCurrency} does not match parent currency ${parentCurrency}.`
    );
  }
  const next = direction === "increase" ? parentMinor + amountMinor : parentMinor - amountMinor;
  return assertPositiveNightlyMinor(next, "Derived nightly price");
}

export function convertIfNeeded(
  value: MoneyMinor,
  to: SupportedCurrency,
  snapshot: ExchangeRateSnapshot | null
): MoneyMinor {
  const converted = convertMoney(value, to, snapshot);
  assertSafeMinor(converted.amountMinor, "Converted amount");
  return converted;
}

export function addMinor(a: number, b: number): number {
  const sum = a + b;
  return assertSafeMinor(sum, "Total");
}

export function multiplyNights(nightlyMinor: number, nights: number): number {
  if (!Number.isInteger(nights) || nights < 1) {
    throw new DomainError("VALIDATION_ERROR", "Night count must be a positive integer.");
  }
  const total = nightlyMinor * nights;
  return assertSafeMinor(total, "Stay total");
}

export function moneyFromMinor(amountMinor: number, currency: SupportedCurrency): MoneyMinor {
  return money(assertSafeMinor(amountMinor), currency);
}
