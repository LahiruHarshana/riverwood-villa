import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/require-admin";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { isDomainError } from "@/lib/domain/errors";
import type { RoomUnitDocument } from "@/lib/domain/inventory/types";
import { getMongoDb } from "@/lib/mongodb";
import { generateIcalExportToken, type RoomTypeIcalFields } from "@/lib/services/ical-sync";

export const runtime = "nodejs";

const tokenSchema = z.object({
  targetType: z.enum(["unit", "room"]),
  targetId: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin();
    const input = tokenSchema.parse(await request.json());
    if (!ObjectId.isValid(input.targetId)) {
      return NextResponse.json({ error: "Invalid target ID." }, { status: 400 });
    }

    const token = generateIcalExportToken();
    const db = await getMongoDb();
    const oid = new ObjectId(input.targetId);
    const now = new Date();

    if (input.targetType === "unit") {
      const result = await db
        .collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits)
        .updateOne({ _id: oid }, { $set: { icalExportToken: token, updatedAt: now, updatedBy: admin.uid } });
      if (result.matchedCount === 0) {
        return NextResponse.json({ error: "Physical room not found." }, { status: 404 });
      }
    } else {
      const result = await db
        .collection<RoomTypeIcalFields>(roomsCollectionName())
        .updateOne({ _id: oid }, { $set: { icalExportToken: token, updatedAt: now, updatedBy: admin.uid } });
      if (result.matchedCount === 0) {
        return NextResponse.json({ error: "Room type not found." }, { status: 404 });
      }
    }

    return NextResponse.json({ ok: true, icalExportToken: token });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed." }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("Failed to generate iCal export token:", error);
    return NextResponse.json({ error: "Failed to generate export token." }, { status: 500 });
  }
}
