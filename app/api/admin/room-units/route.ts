import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { serializeRoomUnit } from "@/lib/api/serialize-room-unit";
import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { isDomainError } from "@/lib/domain/errors";
import { verifyInventoryV2Indexes } from "@/lib/db/inventory-indexes";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { createRoomUnit, listRoomUnits } from "@/lib/services/room-units";
import { getVillaConfiguration } from "@/lib/services/villa-inventory";
import { summarizePhysicalUnits } from "@/lib/inventory/unit-counts";
import { roomUnitCreateSchema } from "@/lib/validation/inventory";
import { COLLECTION_NAMES } from "@/lib/db/collections";

export const runtime = "nodejs";

const listQuerySchema = z.object({
  roomTypeId: z.string().optional(),
  operationalStatus: z.enum(["in_service", "out_of_service", "archived"]).optional(),
  floor: z.string().optional(),
  search: z.string().optional(),
  villa: z.enum(["included", "excluded", "any"]).optional(),
});

export async function GET(request: NextRequest) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const params = listQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    let units = await listRoomUnits(db, {
      roomTypeId: params.roomTypeId,
      operationalStatus: params.operationalStatus,
    });

    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      units = units.filter(
        (u) =>
          u.roomNumber.toLowerCase().includes(q) ||
          (u.internalName ?? "").toLowerCase().includes(q) ||
          (u.floor ?? "").toLowerCase().includes(q)
      );
    }

    if (params.floor?.trim()) {
      const floor = params.floor.trim().toLowerCase();
      units = units.filter((u) => (u.floor ?? "").toLowerCase() === floor);
    }

    const villa = await getVillaConfiguration(db);
    const included = new Set((villa?.includedUnitIds ?? []).map((id) => id.toString()));
    const excluded = new Set((villa?.excludedUnitIds ?? []).map((id) => id.toString()));
    if (params.villa === "included") units = units.filter((unit) => included.has(unit._id.toString()));
    if (params.villa === "excluded") units = units.filter((unit) => !included.has(unit._id.toString()));

    const today = new Date().toISOString().slice(0, 10);
    const allocated = await db
      .collection(COLLECTION_NAMES.inventoryNights)
      .find({ active: true, dateKey: { $gte: today }, unitId: { $in: units.map((unit) => unit._id) } })
      .project({ unitId: 1 })
      .toArray();
    const allocatedIds = new Set(allocated.map((row) => String(row.unitId)));
    const summary = summarizePhysicalUnits(units);
    const counts = {
      total: units.length,
      configured: summary.configured,
      in_service: summary.inService,
      out_of_service: summary.outOfService,
      archived: summary.archived,
    };

    return NextResponse.json({
      units: units.map((unit) => ({
        ...serializeRoomUnit(unit),
        villaInclusion: included.has(unit._id.toString())
          ? "included"
          : excluded.has(unit._id.toString())
            ? "excluded"
            : villa
              ? "excluded"
              : "unknown",
        upcomingAllocation: allocatedIds.has(unit._id.toString()) ? "allocated" : "none",
      })),
      counts,
      inventoryV2Enabled: isInventoryV2Enabled(),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error("List room units failed:", error);
    return NextResponse.json({ error: "Failed to load physical rooms" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const indexCheck = await verifyInventoryV2Indexes(db);
    if (indexCheck.missing.some((m) => m.includes("normalizedRoomNumber"))) {
      return NextResponse.json(
        {
          error: "Physical room indexes are not ready. Run inventory index setup on an isolated database.",
          code: "INDEX_MISSING",
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const unit = await createRoomUnit(db, roomUnitCreateSchema.parse(body), admin.uid);
    return NextResponse.json({ unit: serializeRoomUnit(unit) }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code, details: error.details }, { status: error.httpStatus });
    }
    console.error("Create room unit failed:", error);
    return NextResponse.json({ error: "Failed to create physical room" }, { status: 500 });
  }
}