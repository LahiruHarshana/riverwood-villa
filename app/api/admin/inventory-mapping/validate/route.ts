import { NextResponse } from "next/server";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { validateInventoryMapping } from "@/lib/services/inventory-mapping";

export const runtime = "nodejs";

export async function POST() {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const report = await validateInventoryMapping(db);
    return NextResponse.json(report);
  } catch (error) {
    console.error("Inventory mapping validation failed:", error);
    return NextResponse.json({ error: "Validation failed" }, { status: 500 });
  }
}