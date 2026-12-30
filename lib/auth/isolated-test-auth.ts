import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { isIsolatedTestAuthRequested } from "@/lib/auth/isolated-test-auth-flags";

type IsolatedAdminIdentity = {
  uid: string;
  email?: string;
  adminClaim: boolean;
  allowlisted: boolean;
};

const COOKIE_PREFIX = "isolated-test.";

/**
 * Test-process-only administrator boundary for isolated local publication tests.
 * Disabled unless the process is non-production and explicitly opted in.
 * Never available on Vercel production or when NODE_ENV is production.
 */
export function isIsolatedTestAuthEnabled(): boolean {
  return isIsolatedTestAuthRequested(process.env);
}

export function createIsolatedTestSessionCookie(): string {
  const secret = process.env.RIVERWOOD_ISOLATED_TEST_AUTH_SECRET;
  if (!secret) throw new Error("Isolated test auth secret is not configured.");
  const payload = "riverwood-isolated-admin";
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return `${COOKIE_PREFIX}${signature}`;
}

export function verifyIsolatedTestSession(cookieValue: string | undefined): IsolatedAdminIdentity | null {
  if (!isIsolatedTestAuthEnabled() || !cookieValue?.startsWith(COOKIE_PREFIX)) return null;
  const secret = process.env.RIVERWOOD_ISOLATED_TEST_AUTH_SECRET;
  if (!secret) return null;
  const expected = createIsolatedTestSessionCookie();
  const actual = Buffer.from(cookieValue);
  const wanted = Buffer.from(expected);
  if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) return null;
  return {
    uid: "isolated-test-admin",
    email: "isolated-admin@riverwood.test",
    adminClaim: true,
    allowlisted: true,
  };
}
