export const MAPPING_APPROVAL_STATUSES = [
  "unmapped",
  "draft",
  "needs_review",
  "approved",
  "unknown",
] as const;

export type MappingApprovalStatus = (typeof MAPPING_APPROVAL_STATUSES)[number];

export function normalizeMappingApprovalStatus(
  value: string | null | undefined
): MappingApprovalStatus {
  if (value == null || value === "") return "unknown";
  if (MAPPING_APPROVAL_STATUSES.includes(value as MappingApprovalStatus)) {
    return value as MappingApprovalStatus;
  }
  return "unknown";
}

export function formatMappingApprovalLabel(status: MappingApprovalStatus): string {
  switch (status) {
    case "unmapped":
      return "Unmapped";
    case "draft":
      return "Draft";
    case "needs_review":
      return "Needs review";
    case "approved":
      return "Approved";
    case "unknown":
      return "Unknown";
    default:
      return "Unknown";
  }
}

export function mappingActivationSafe(status: MappingApprovalStatus): boolean {
  return status === "approved";
}