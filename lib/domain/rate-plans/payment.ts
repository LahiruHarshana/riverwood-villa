import { DomainError } from "@/lib/domain/errors";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import type { PaymentMethodSetting } from "@/lib/domain/settings/types";
import type { PaymentPolicy } from "@/lib/domain/rate-plans/types";
import { percentOfMinor } from "@/lib/domain/rate-plans/money";

export type PaymentIssue = { field: string; message: string };

const ALLOWED_METHODS: PaymentMethodSetting[] = ["pay_at_property", "bank_transfer"];

export function validatePaymentPolicy(
  policy: PaymentPolicy,
  planCurrency: SupportedCurrency,
  allowedPropertyMethods: PaymentMethodSetting[] = ALLOWED_METHODS
): PaymentIssue[] {
  const issues: PaymentIssue[] = [];

  if (!policy.eligibleMethods.length) {
    issues.push({ field: "eligibleMethods", message: "Select at least one eligible payment method." });
  }
  for (const method of policy.eligibleMethods) {
    if (!ALLOWED_METHODS.includes(method) || !allowedPropertyMethods.includes(method)) {
      issues.push({
        field: "eligibleMethods",
        message: `Payment method ${method} is not an approved property payment method.`,
      });
    }
  }

  if (policy.prepayment === "percent_deposit") {
    if (
      policy.depositPercentBps == null ||
      !Number.isInteger(policy.depositPercentBps) ||
      policy.depositPercentBps <= 0
    ) {
      issues.push({ field: "depositPercentBps", message: "Percentage deposits must be greater than zero." });
    } else if (policy.depositPercentBps > 10_000) {
      issues.push({ field: "depositPercentBps", message: "Percentage deposits cannot exceed 100%." });
    }
  }

  if (policy.prepayment === "fixed_deposit") {
    if (policy.depositAmountMinor == null || !Number.isInteger(policy.depositAmountMinor) || policy.depositAmountMinor <= 0) {
      issues.push({ field: "depositAmountMinor", message: "Fixed deposits must be greater than zero." });
    }
    if (policy.depositCurrency && policy.depositCurrency !== planCurrency) {
      issues.push({
        field: "depositCurrency",
        message: `Deposit currency ${policy.depositCurrency} does not match the rate plan currency ${planCurrency}.`,
      });
    }
  }

  if (
    policy.depositDueDaysBeforeArrival != null &&
    (!Number.isInteger(policy.depositDueDaysBeforeArrival) || policy.depositDueDaysBeforeArrival < 0)
  ) {
    issues.push({ field: "depositDueDaysBeforeArrival", message: "Deposit due windows cannot be negative." });
  }

  if (policy.prepayment === "none" && (policy.depositPercentBps != null || policy.depositAmountMinor != null)) {
    issues.push({
      field: "prepayment",
      message: "Deposit amounts cannot be set when no prepayment is required.",
    });
  }

  return issues;
}

export function calculateDepositPreview(input: {
  policy: PaymentPolicy;
  stayTotalMinor: number;
}): {
  requiredDepositMinor: number;
  remainingAmountMinor: number;
  prepayment: PaymentPolicy["prepayment"];
} {
  const total = input.stayTotalMinor;
  if (total < 0) {
    throw new DomainError("VALIDATION_ERROR", "Stay total cannot be negative.");
  }

  let required = 0;
  if (input.policy.prepayment === "full") {
    required = total;
  } else if (input.policy.prepayment === "percent_deposit") {
    required = percentOfMinor(total, input.policy.depositPercentBps || 0);
  } else if (input.policy.prepayment === "fixed_deposit") {
    required = input.policy.depositAmountMinor || 0;
    if (required > total) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Fixed deposit cannot exceed the calculated stay total during preview."
      );
    }
  }

  if (required > total) {
    throw new DomainError("VALIDATION_ERROR", "Required deposit cannot exceed the stay total.");
  }

  return {
    requiredDepositMinor: required,
    remainingAmountMinor: total - required,
    prepayment: input.policy.prepayment,
  };
}

export function assertPaymentPolicy(
  policy: PaymentPolicy,
  planCurrency: SupportedCurrency,
  allowedPropertyMethods?: PaymentMethodSetting[]
): void {
  const issues = validatePaymentPolicy(policy, planCurrency, allowedPropertyMethods);
  if (issues.length) {
    throw new DomainError("VALIDATION_ERROR", issues[0].message, { details: { issues } });
  }
}
