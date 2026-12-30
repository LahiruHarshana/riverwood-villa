import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { archiveRoomAmenity, restoreRoomAmenity, updateRoomAmenity } from "@/lib/services/room-amenities";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    const { id } = await context.params;
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const body = await request.json();
    const updated = await updateRoomAmenity(db, id, body);
    return NextResponse.json({
      amenity: {
        id: updated._id.toString(),
        key: updated.key,
        displayName: updated.displayName,
        active: updated.active,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Failed to update amenity" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    const { id } = await context.params;
    const body = (await request.json()) as { action?: string };
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const updated =
      body.action === "restore" ? await restoreRoomAmenity(db, id) : await archiveRoomAmenity(db, id);
    return NextResponse.json({
      amenity: {
        id: updated._id.toString(),
        active: updated.active,
      },
    });
  } catch (error) {
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Failed to update amenity state" }, { status: 500 });
  }
}