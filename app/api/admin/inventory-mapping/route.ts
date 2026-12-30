import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { getInventoryMappingReport, updateInventoryMapping } from "@/lib/services/inventory-mapping";

export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const rows = await getInventoryMappingReport(db);
    return NextResponse.json({ rows });
  } catch (error) {
    console.error("Inventory mapping report failed:", error);
    return NextResponse.json({ error: "Failed to load inventory mapping" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const row = await updateInventoryMapping(db, await request.json(), admin.uid);
    return NextResponse.json({ row });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code, details: error.details }, { status: error.httpStatus });
    }
    console.error("Inventory mapping update failed:", error);
    return NextResponse.json({ error: "Failed to update mapping" }, { status: 500 });
  }
}