import { NextResponse } from "next/server";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { buildInventoryReadinessSummary } from "@/lib/services/inventory-readiness-admin";

export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const summary = await buildInventoryReadinessSummary(db);
    return NextResponse.json(summary);
  } catch (error) {
    console.error("Inventory readiness failed:", error);
    return NextResponse.json({ error: "Failed to load readiness summary" }, { status: 500 });
  }
}