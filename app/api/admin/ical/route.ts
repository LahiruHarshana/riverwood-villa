import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/require-admin";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { isDomainError } from "@/lib/domain/errors";
import type { RoomUnitDocument } from "@/lib/domain/inventory/types";
import { validateIcalImportUrl } from "@/lib/ical/ssrf";
import { getMongoDb } from "@/lib/mongodb";
import type { RoomTypeIcalFields } from "@/lib/services/ical-sync";

export const runtime = "nodejs";

const updateIcalSchema = z.object({
  targetType: z.enum(["unit", "room"]),
  targetId: z.string().min(1),
  icalImportUrl: z.string().max(2000).optional().default(""),
  icalSyncEnabled: z.boolean(),
});

export async function GET() {
  try {
    await requireAdmin();
    const db = await getMongoDb();

    const [rooms, units] = await Promise.all([
      db
        .collection<RoomTypeIcalFields>(roomsCollectionName())
        .find({ status: { $ne: "inactive" }, isAvailable: { $ne: false } })
        .sort({ sortOrder: 1, name: 1 })
        .toArray(),
      db
        .collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits)
        .find({ operationalStatus: { $ne: "archived" } })
        .sort({ normalizedRoomNumber: 1 })
        .toArray(),
    ]);

    const roomNameById = new Map(rooms.map((r) => [r._id.toString(), r.name || "Room"]));

    return NextResponse.json({
      units: units.map((u) => ({
        targetType: "unit" as const,
        targetId: u._id.toString(),
        label: u.roomNumber,
        sublabel: roomNameById.get(u.roomTypeId.toString()) || "Room",
        operationalStatus: u.operationalStatus,
        exportSlugOrId: u.normalizedRoomNumber.toLowerCase(),
        icalImportUrl: u.icalImportUrl || "",
        icalSyncEnabled: Boolean(u.icalSyncEnabled),
        hasExportToken: Boolean(u.icalExportToken),
        icalExportToken: u.icalExportToken || null,
        icalLastSyncedAt: u.icalLastSyncedAt ? u.icalLastSyncedAt.toISOString() : null,
        icalLastSyncStatus: u.icalLastSyncStatus || null,
        icalLastSyncError: u.icalLastSyncError || null,
      })),
      rooms: rooms.map((r) => ({
        targetType: "room" as const,
        targetId: r._id.toString(),
        label: r.name || "Room",
        sublabel: r.slug || r._id.toString(),
        exportSlugOrId: r.slug || r._id.toString(),
        icalImportUrl: r.icalImportUrl || "",
        icalSyncEnabled: Boolean(r.icalSyncEnabled),
        hasExportToken: Boolean(r.icalExportToken),
        icalExportToken: r.icalExportToken || null,
        icalLastSyncedAt: r.icalLastSyncedAt ? r.icalLastSyncedAt.toISOString() : null,
        icalLastSyncStatus: r.icalLastSyncStatus || null,
        icalLastSyncError: r.icalLastSyncError || null,
      })),
    });
  } catch (error) {
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("Failed to list iCal settings:", error);
    return NextResponse.json({ error: "Failed to load iCal settings." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const admin = await requireAdmin();
    const input = updateIcalSchema.parse(await request.json());
    if (!ObjectId.isValid(input.targetId)) {
      return NextResponse.json({ error: "Invalid target ID." }, { status: 400 });
    }

    const trimmedUrl = input.icalImportUrl.trim();
    if (trimmedUrl) {
      try {
        validateIcalImportUrl(trimmedUrl);
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : "Invalid iCal import URL." },
          { status: 400 }
        );
      }
    } else if (input.icalSyncEnabled) {
      return NextResponse.json(
        { error: "An HTTPS iCal import URL is required when sync is enabled." },
        { status: 400 }
      );
    }

    const db = await getMongoDb();
    const oid = new ObjectId(input.targetId);
    const now = new Date();
    const updateFields = {
      icalImportUrl: trimmedUrl,
      icalSyncEnabled: input.icalSyncEnabled,
      updatedAt: now,
      updatedBy: admin.uid,
    };

    if (input.targetType === "unit") {
      const result = await db
        .collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits)
        .updateOne({ _id: oid }, { $set: updateFields });
      if (result.matchedCount === 0) {
        return NextResponse.json({ error: "Physical room not found." }, { status: 404 });
      }
    } else {
      const result = await db
        .collection<RoomTypeIcalFields>(roomsCollectionName())
        .updateOne({ _id: oid }, { $set: updateFields });
      if (result.matchedCount === 0) {
        return NextResponse.json({ error: "Room type not found." }, { status: 404 });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed." }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("Failed to update iCal settings:", error);
    return NextResponse.json({ error: "Failed to update iCal settings." }, { status: 500 });
  }
}
