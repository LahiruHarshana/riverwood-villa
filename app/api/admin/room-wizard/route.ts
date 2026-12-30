import { NextRequest, NextResponse } from "next/server";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { saveRoomWizardDraft } from "@/lib/services/room-wizard-persistence";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const body = (await request.json()) as { payload?: unknown };
    const db = await getMongoDb();
    const result = await saveRoomWizardDraft(db, { payload: body.payload });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("Room wizard draft create failed:", error);
    return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
  }
}