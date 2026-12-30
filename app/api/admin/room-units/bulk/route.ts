import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { serializeRoomUnit } from "@/lib/api/serialize-room-unit";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { bulkRoomUnitCreateSchema, createRoomUnitsBulk, previewBulkRoomUnits } from "@/lib/services/room-units-bulk";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const body = await request.json();
    const previewOnly = Boolean(body?.preview);
    const parsed = bulkRoomUnitCreateSchema.parse(body);

    if (previewOnly) {
      const preview = await previewBulkRoomUnits(db, parsed);
      return NextResponse.json(preview);
    }

    const units = await createRoomUnitsBulk(db, parsed, admin.uid);
    return NextResponse.json({ units: units.map(serializeRoomUnit) }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code, details: error.details }, { status: error.httpStatus });
    }
    console.error("Bulk room unit create failed:", error);
    return NextResponse.json({ error: "Failed to create physical rooms" }, { status: 500 });
  }
}