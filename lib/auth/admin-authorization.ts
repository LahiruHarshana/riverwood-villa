/**
 * Pure administrator authorization helpers (no Firebase / server-only imports).
 * Used by require-admin and unit tests.
 */

export function isAuthorizedAdmin(input: {
  uid: string;
  claims?: Record<string, unknown>;
  allowlist?: string[];
}): boolean {
  const adminClaim = input.claims?.admin === true || input.claims?.role === "admin";
  const allowlisted = (input.allowlist || []).includes(input.uid);
  return Boolean(adminClaim || allowlisted);
}

export function parseAdminUidAllowlist(raw: string | undefined): string[] {
  return (raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
