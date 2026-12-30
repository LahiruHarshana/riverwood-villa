import "server-only";

import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";
import { initAdminApp } from "@/lib/firebase-admin";
import { DomainError } from "@/lib/domain/errors";
import { isAuthorizedAdmin, parseAdminUidAllowlist } from "@/lib/auth/admin-authorization";
import { verifyIsolatedTestSession } from "@/lib/auth/isolated-test-auth";

export type AdminIdentity = {
  uid: string;
  email?: string;
  adminClaim: boolean;
  allowlisted: boolean;
};

export { isAuthorizedAdmin };

function parseAllowlist(): Set<string> {
  return new Set(parseAdminUidAllowlist(process.env.ADMIN_UID_ALLOWLIST));
}

/**
 * Verifies the `__session` cookie holds a Firebase ID token (see session route),
 * then requires either custom claim `admin: true` OR membership in ADMIN_UID_ALLOWLIST.
 *
 * Valid Firebase auth alone is insufficient for privileged operations.
 */
export async function requireAdmin(): Promise<AdminIdentity> {
  const cookieStore = await cookies();
  const session = cookieStore.get("__session")?.value;

  if (!session) {
    throw new DomainError("UNAUTHORIZED", "Authentication required.");
  }

  const isolated = verifyIsolatedTestSession(session);
  if (isolated) return isolated;

  try {
    initAdminApp();
    const decoded = await getAuth().verifyIdToken(session, true);

    const adminClaim = decoded.admin === true || decoded.role === "admin";
    const allowlisted = parseAllowlist().has(decoded.uid);

    if (!adminClaim && !allowlisted) {
      throw new DomainError(
        "FORBIDDEN",
        "Authenticated user is not authorized as an administrator."
      );
    }

    return {
      uid: decoded.uid,
      email: decoded.email,
      adminClaim,
      allowlisted,
    };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError("UNAUTHORIZED", "Invalid or expired admin session.");
  }
}

/** Test/helper variant that verifies a raw ID token string. */
export async function requireAdminFromIdToken(idToken: string): Promise<AdminIdentity> {
  if (!idToken) {
    throw new DomainError("UNAUTHORIZED", "Authentication required.");
  }

  try {
    initAdminApp();
    const decoded = await getAuth().verifyIdToken(idToken, true);
    const adminClaim = decoded.admin === true || decoded.role === "admin";
    const allowlisted = parseAllowlist().has(decoded.uid);

    if (!adminClaim && !allowlisted) {
      throw new DomainError("FORBIDDEN", "Authenticated user is not authorized as an administrator.");
    }

    return {
      uid: decoded.uid,
      email: decoded.email,
      adminClaim,
      allowlisted,
    };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError("UNAUTHORIZED", "Invalid or expired admin session.");
  }
}
