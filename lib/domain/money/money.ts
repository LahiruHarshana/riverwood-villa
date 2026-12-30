import { DomainError } from "@/lib/domain/errors";
import type { ExchangeRateSnapshot, MoneyMinor, SupportedCurrency } from "@/lib/domain/money/types";
import { SUPPORTED_CURRENCIES } from "@/lib/domain/money/types";

export function assertCurrency(value: string): SupportedCurrency {
  if (!SUPPORTED_CURRENCIES.includes(value as SupportedCurrency)) {
    throw new DomainError("VALIDATION_ERROR", `Unsupported currency: ${value}`);
  }
  return value as SupportedCurrency;
}

/** Convert a major-unit float (legacy) to minor units with half-up rounding. */
export function majorToMinor(amount: number, currency: SupportedCurrency): number {
  assertCurrency(currency);
  if (!Number.isFinite(amount)) {
    throw new DomainError("VALIDATION_ERROR", "Amount must be a finite number.");
  }
  const factor = 100;
  return Math.round(amount * factor + Number.EPSILON);
}

export function minorToMajor(amountMinor: number): number {
  return amountMinor / 100;
}

export function money(amountMinor: number, currency: SupportedCurrency): MoneyMinor {
  if (!Number.isInteger(amountMinor)) {
    throw new DomainError("VALIDATION_ERROR", "amountMinor must be an integer.");
  }
  return { amountMinor, currency: assertCurrency(currency) };
}

export function addMoney(a: MoneyMinor, b: MoneyMinor): MoneyMinor {
  if (a.currency !== b.currency) {
    throw new DomainError("VALIDATION_ERROR", "Cannot add money in different currencies.");
  }
  return money(a.amountMinor + b.amountMinor, a.currency);
}

export function multiplyMinor(amountMinor: number, factor: number): number {
  if (!Number.isFinite(factor) || factor < 0) {
    throw new DomainError("VALIDATION_ERROR", "Invalid multiplication factor.");
  }
  return Math.round(amountMinor * factor + Number.EPSILON);
}

/**
 * Convert using an explicit rate snapshot. Rate is `to = from * rate` as a decimal string.
 * Does not invent rates.
 */
export function convertMoney(
  value: MoneyMinor,
  to: SupportedCurrency,
  snapshot: ExchangeRateSnapshot | null
): MoneyMinor {
  if (value.currency === to) return value;
  if (!snapshot || snapshot.from !== value.currency || snapshot.to !== to) {
    throw new DomainError("EXCHANGE_RATE_REQUIRED", `Missing exchange rate for ${value.currency} → ${to}.`);
  }
  const rate = Number(snapshot.rate);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new DomainError("VALIDATION_ERROR", "Exchange rate must be a positive number.");
  }
  return money(Math.round(value.amountMinor * rate + Number.EPSILON), to);
}

/** Safe conversion from legacy pricePerNight number fields. */
export function legacyPriceToMinor(pricePerNight: number | undefined | null, currency: string): MoneyMinor {
  const cur = assertCurrency(currency || "USD");
  return money(majorToMinor(Number(pricePerNight || 0), cur), cur);
}
