import { describe, expect, it } from "vitest";
import {
  formatMappingApprovalLabel,
  mappingActivationSafe,
  normalizeMappingApprovalStatus,
} from "@/lib/admin/inventory-mapping-ui";

describe("inventory mapping UI contract", () => {
  it("normalizes missing approval as unknown", () => {
    expect(normalizeMappingApprovalStatus(undefined)).toBe("unknown");
    expect(normalizeMappingApprovalStatus(null)).toBe("unknown");
    expect(normalizeMappingApprovalStatus("")).toBe("unknown");
  });

  it("never treats unknown as activation-safe", () => {
    expect(mappingActivationSafe("unknown")).toBe(false);
    expect(mappingActivationSafe("needs_review")).toBe(false);
    expect(mappingActivationSafe("approved")).toBe(true);
  });

  it("formats labels without throwing", () => {
    expect(formatMappingApprovalLabel(normalizeMappingApprovalStatus(undefined))).toBe("Unknown");
    expect(formatMappingApprovalLabel("approved")).toBe("Approved");
  });
});