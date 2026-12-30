import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { createRoomAmenity, listRoomAmenities } from "@/lib/services/room-amenities";

export const runtime = "nodejs";

const listQuery = z.object({
  category: z.string().optional(),
  active: z.enum(["true", "false", "all"]).optional(),
  search: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const params = listQuery.parse(Object.fromEntries(request.nextUrl.searchParams));
    const active =
      params.active === "true" ? true : params.active === "false" ? false : undefined;
    const amenities = await listRoomAmenities(db, {
      category: params.category,
      active,
      search: params.search,
    });
    return NextResponse.json({
      amenities: amenities.map((a) => ({
        id: a._id.toString(),
        key: a.key,
        displayName: a.displayName,
        category: a.category,
        iconId: a.iconId,
        description: a.description,
        displayOrder: a.displayOrder,
        active: a.active,
        publicVisible: a.publicVisible,
        usageCount: a.usageCount ?? 0,
        updatedAt: a.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error("List amenities failed:", error);
    return NextResponse.json({ error: "Failed to load amenities" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const body = await request.json();
    const created = await createRoomAmenity(db, body);
    return NextResponse.json(
      {
        amenity: {
          id: created._id.toString(),
          key: created.key,
          displayName: created.displayName,
          category: created.category,
          iconId: created.iconId,
          active: created.active,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("Create amenity failed:", error);
    return NextResponse.json({ error: "Failed to create amenity" }, { status: 500 });
  }
}