import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { serializeRoomUnit } from "@/lib/api/serialize-room-unit";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { getRoomUnit, updateRoomUnit } from "@/lib/services/room-units";
import { getVillaConfiguration } from "@/lib/services/villa-inventory";
import { roomUnitUpdateSchema } from "@/lib/validation/inventory";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { ObjectId } from "mongodb";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    const { id } = await context.params;
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const unit = await getRoomUnit(db, id);
    if (!unit) {
      return NextResponse.json({ error: "Physical room not found" }, { status: 404 });
    }
    const room = await db.collection(roomsCollectionName()).findOne({ _id: unit.roomTypeId });
    const villa = await getVillaConfiguration(db);
    const included = villa?.includedUnitIds?.some((unitId) => unitId.equals(unit._id)) ?? false;
    const today = new Date().toISOString().slice(0, 10);
    const allocations = await db
      .collection(COLLECTION_NAMES.inventoryNights)
      .find({ unitId: unit._id, active: true, dateKey: { $gte: today } })
      .sort({ dateKey: 1 })
      .limit(20)
      .toArray();
    const blocks = await db
      .collection(COLLECTION_NAMES.roomBlocks)
      .find({ roomId: unit.roomTypeId, active: true })
      .limit(20)
      .toArray();
    const mapping = room?.inventoryMapping as { proposedUnitIds?: ObjectId[]; approvalStatus?: string } | undefined;
    const mapped = mapping?.proposedUnitIds?.some((unitId) => unitId.equals(unit._id)) ?? false;

    return NextResponse.json({
      unit: {
        ...serializeRoomUnit(unit),
        villaInclusion: villa ? (included ? "included" : "excluded") : "unknown",
        upcomingAllocation: allocations.length ? "allocated" : "none",
      },
      parentRoomType: room
        ? { id: unit.roomTypeId.toString(), name: String(room.name ?? "Room type"), slug: String(room.slug ?? "") }
        : null,
      configurationReadiness: mapped ? mapping?.approvalStatus ?? "draft" : "Unknown mapping",
      upcomingAllocations: allocations.map((row) => ({
        dateKey: row.dateKey,
        allocationType: row.allocationType,
      })),
      roomBlocks: blocks.map((row) => ({
        dateKey: row.dateKey,
        source: row.source,
        active: row.active,
      })),
      history: [
        { at: unit.createdAt.toISOString(), action: "created", actor: unit.createdBy },
        { at: unit.updatedAt.toISOString(), action: "updated", actor: unit.updatedBy },
      ],
    });
  } catch (error) {
    console.error("Get room unit failed:", error);
    return NextResponse.json({ error: "Failed to load physical room" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    const { id } = await context.params;
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const body = roomUnitUpdateSchema.parse(await request.json());
    const unit = await updateRoomUnit(db, id, body, admin.uid);
    return NextResponse.json({ unit: serializeRoomUnit(unit) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code, details: error.details }, { status: error.httpStatus });
    }
    console.error("Update room unit failed:", error);
    return NextResponse.json({ error: "Failed to update physical room" }, { status: 500 });
  }
}