import { NextRequest, NextResponse } from "next/server";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { serializeRoomUnit } from "@/lib/api/serialize-room-unit";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { archiveRoomUnit } from "@/lib/services/room-units";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: NextRequest, context: RouteContext) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    const { id } = await context.params;
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const unit = await archiveRoomUnit(db, id, admin.uid);
    return NextResponse.json({ unit: serializeRoomUnit(unit) });
  } catch (error) {
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code, details: error.details }, { status: error.httpStatus });
    }
    console.error("Archive room unit failed:", error);
    return NextResponse.json({ error: "Failed to archive physical room" }, { status: 500 });
  }
}