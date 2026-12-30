import { NextResponse } from "next/server";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { ensureCalendarIndexesIfIsolated } from "@/lib/db/calendar-indexes";
import { ensureReservationIndexesIfIsolated } from "@/lib/db/reservation-indexes";
import { isDomainError } from "@/lib/domain/errors";
import { getMongoClient, getMongoDb } from "@/lib/mongodb";

export async function withAdminReservationDb() {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return { admin: null, db: null, client: null, response: admin };
  const db = await getMongoDb();
  const client = await getMongoClient();
  await ensureCalendarIndexesIfIsolated(db);
  await ensureReservationIndexesIfIsolated(db);
  return { admin, db, client, response: null };
}

export function reservationErrorResponse(error: unknown): NextResponse {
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
