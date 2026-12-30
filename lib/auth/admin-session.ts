import { NextResponse } from "next/server";
import { requireAdmin, type AdminIdentity } from "@/lib/auth/require-admin";
import { DomainError, isDomainError } from "@/lib/domain/errors";

/**
 * Route-handler helper: returns AdminIdentity or a NextResponse error.
 * Replaces cookie-presence-only checks on privileged APIs.
 */
export async function requireAdminOrResponse(): Promise<AdminIdentity | NextResponse> {
  try {
    return await requireAdmin();
  } catch (error) {
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export function isNextResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
}

export function domainErrorResponse(error: unknown): NextResponse {
  if (error instanceof DomainError || isDomainError(error)) {
    return NextResponse.json(
      { error: error.message, code: error.code, details: error.details },
      { status: error.httpStatus }
    );
  }
  console.error(error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
