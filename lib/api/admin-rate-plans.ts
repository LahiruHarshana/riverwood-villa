import { NextResponse } from "next/server";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { ensureCalendarIndexesIfIsolated } from "@/lib/db/calendar-indexes";
import { ensureDynamicPricingIndexesIfIsolated } from "@/lib/db/dynamic-pricing-indexes";
import { ensureRatePlanIndexesIfIsolated } from "@/lib/db/rate-plan-indexes";
import { isDomainError } from "@/lib/domain/errors";
import { getMongoDb } from "@/lib/mongodb";

export async function withAdminDb() {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return { admin: null, db: null, response: admin };
  const db = await getMongoDb();
  await ensureRatePlanIndexesIfIsolated(db);
  await ensureDynamicPricingIndexesIfIsolated(db);
  await ensureCalendarIndexesIfIsolated(db);
  return { admin, db, response: null };
}

export function ratePlanErrorResponse(error: unknown): NextResponse {
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { error: error.issues[0]?.message || "Validation failed.", code: "VALIDATION_ERROR", details: error.issues },
      { status: 400 }
    );
  }
  if (isDomainError(error)) {
    return NextResponse.json(
      { error: error.message, code: error.code, details: error.details },
      { status: error.httpStatus }
    );
  }
  console.error(error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
