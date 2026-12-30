import { DomainError } from "@/lib/domain/errors";
import { assertCurrency } from "@/lib/domain/money/money";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import { RATE_PLAN_LIMITS, type CancellationPolicy, type PenaltyType } from "@/lib/domain/rate-plans/types";
import { percentOfMinor } from "@/lib/domain/rate-plans/money";

export type CancellationIssue = { field: string; message: string };

function validatePenalty(
  field: string,
  penaltyType: PenaltyType,
  percentBps: number | null,
  amountMinor: number | null,
  currency: SupportedCurrency | null,
  planCurrency: SupportedCurrency
): CancellationIssue[] {
  const issues: CancellationIssue[] = [];
  if (penaltyType === "percent") {
    if (percentBps == null || !Number.isInteger(percentBps) || percentBps <= 0 || percentBps > 10_000) {
      issues.push({ field, message: "Percentage penalties must be between 0.01% and 100%." });
    }
  }
  if (penaltyType === "fixed_amount") {
    if (amountMinor == null || !Number.isInteger(amountMinor) || amountMinor <= 0) {
      issues.push({ field, message: "Fixed cancellation amounts must be greater than zero." });
    }
    if (!currency) {
      issues.push({ field, message: "Fixed cancellation amounts require a currency." });
    } else {
      try {
        assertCurrency(currency);
      } catch {
        issues.push({ field, message: `Unsupported cancellation currency: ${currency}.` });
      }
      if (currency !== planCurrency) {
        issues.push({
          field,
          message: `Cancellation currency ${currency} does not match the rate plan currency ${planCurrency}.`,
        });
      }
    }
  }
  if (penaltyType !== "percent" && percentBps != null) {
    issues.push({ field, message: "Percentage values are only valid for percentage penalties." });
  }
  if (penaltyType !== "fixed_amount" && amountMinor != null) {
    issues.push({ field, message: "Fixed amounts are only valid for fixed-amount penalties." });
  }
  return issues;
}

export function validateCancellationPolicy(
  policy: CancellationPolicy,
  planCurrency: SupportedCurrency,
  options?: { checkInTime?: string | null }
): CancellationIssue[] {
  const issues: CancellationIssue[] = [];

  if (policy.windows.length > RATE_PLAN_LIMITS.maxCancellationWindows) {
    issues.push({ field: "windows", message: "Too many cancellation windows." });
  }

  const seenDays = new Set<number>();
  for (const [index, window] of policy.windows.entries()) {
    const field = `windows.${index}`;
    if (!Number.isInteger(window.daysBeforeArrival) || window.daysBeforeArrival < 0) {
      issues.push({ field, message: "Cancellation windows cannot use a negative number of days." });
    }
    if (seenDays.has(window.daysBeforeArrival)) {
      issues.push({ field, message: "Cancellation windows cannot overlap on the same cutoff day." });
    }
    seenDays.add(window.daysBeforeArrival);
    issues.push(
      ...validatePenalty(
        field,
        window.penaltyType,
        window.percentBps,
        window.amountMinor,
        window.currency,
        planCurrency
      )
    );
  }

  const sorted = [...policy.windows].sort((a, b) => b.daysBeforeArrival - a.daysBeforeArrival);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].daysBeforeArrival === sorted[i - 1].daysBeforeArrival) {
      issues.push({ field: "windows", message: "Cancellation policy tiers overlap." });
    }
  }

  issues.push(
    ...validatePenalty(
      "noShow",
      policy.noShow.penaltyType,
      policy.noShow.percentBps,
      policy.noShow.amountMinor,
      policy.noShow.currency,
      planCurrency
    )
  );

  if (policy.cutoffTime && !/^\d{2}:\d{2}$/.test(policy.cutoffTime)) {
    issues.push({ field: "cutoffTime", message: "Cutoff time must use HH:MM format." });
  }

  const needsCutoff =
    policy.type === "free" ||
    policy.type === "partially_refundable" ||
    policy.windows.some((window) => window.penaltyType === "none" || window.daysBeforeArrival > 0);

  if (needsCutoff && !policy.cutoffTime && !options?.checkInTime) {
    issues.push({
      field: "cutoffTime",
      message:
        "A cancellation cutoff time or property check-in time is required for this policy and has not been configured.",
    });
  }

  if (policy.type === "non_refundable" && policy.windows.some((window) => window.penaltyType === "none")) {
    issues.push({ field: "windows", message: "Non-refundable plans cannot include a free-cancellation window." });
  }

  return issues;
}

export function summarizeCancellationPolicy(policy: CancellationPolicy, timeZone: string): string {
  if (policy.guestSummary.trim()) return policy.guestSummary.trim();
  if (policy.type === "non_refundable") {
    return "This rate is non-refundable. Cancellation charges are not executed in this preview.";
  }
  if (policy.type === "free" && policy.windows.length === 0) {
    return "Free cancellation terms are selected. Exact cutoff timing is shown only when configured.";
  }
  const parts = policy.windows
    .slice()
    .sort((a, b) => b.daysBeforeArrival - a.daysBeforeArrival)
    .map((window) => {
      const when = `${window.daysBeforeArrival} day${window.daysBeforeArrival === 1 ? "" : "s"} before arrival`;
      if (window.penaltyType === "none") return `Free cancellation until ${when}`;
      if (window.penaltyType === "percent") return `${(window.percentBps || 0) / 100}% penalty after ${when}`;
      if (window.penaltyType === "first_night") return `First-night penalty after ${when}`;
      if (window.penaltyType === "full_stay") return `Full-stay penalty after ${when}`;
      return `Fixed penalty after ${when}`;
    });
  const cutoff = policy.cutoffTime ? ` Cutoff time ${policy.cutoffTime} ${timeZone}.` : "";
  return `${parts.join(". ") || "Custom cancellation terms."}.${cutoff}`.trim();
}

export function previewCancellationCharge(input: {
  policy: CancellationPolicy;
  stayTotalMinor: number;
  firstNightMinor: number;
  daysBeforeArrival: number;
}): { penaltyMinor: number; label: string } {
  const applicable = [...input.policy.windows]
    .sort((a, b) => b.daysBeforeArrival - a.daysBeforeArrival)
    .find((window) => input.daysBeforeArrival < window.daysBeforeArrival) 
    ?? [...input.policy.windows].sort((a, b) => a.daysBeforeArrival - b.daysBeforeArrival)[0];

  if (input.policy.type === "non_refundable") {
    return { penaltyMinor: input.stayTotalMinor, label: "Full-stay penalty (non-refundable preview)" };
  }
  if (!applicable || applicable.penaltyType === "none") {
    return { penaltyMinor: 0, label: "No cancellation charge in this preview window" };
  }
  if (applicable.penaltyType === "percent") {
    return {
      penaltyMinor: percentOfMinor(input.stayTotalMinor, applicable.percentBps || 0),
      label: "Percentage cancellation preview",
    };
  }
  if (applicable.penaltyType === "first_night") {
    return { penaltyMinor: input.firstNightMinor, label: "First-night cancellation preview" };
  }
  if (applicable.penaltyType === "fixed_amount") {
    return { penaltyMinor: applicable.amountMinor || 0, label: "Fixed cancellation preview" };
  }
  return { penaltyMinor: input.stayTotalMinor, label: "Full-stay cancellation preview" };
}

export function assertCancellationPolicy(
  policy: CancellationPolicy,
  planCurrency: SupportedCurrency,
  options?: { checkInTime?: string | null; requireComplete?: boolean }
): void {
  const issues = validateCancellationPolicy(policy, planCurrency, options);
  const blocking = options?.requireComplete
    ? issues
    : issues.filter((issue) => !issue.message.includes("has not been configured"));
  if (blocking.length) {
    throw new DomainError("VALIDATION_ERROR", blocking[0].message, { details: { issues: blocking } });
  }
}
