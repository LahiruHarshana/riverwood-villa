import { NextResponse } from "next/server";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { buildDashboardSummary } from "@/lib/services/dashboard-summary";

export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const summary = await buildDashboardSummary(db);
    return NextResponse.json(summary);
  } catch (error) {
    console.error("Dashboard summary failed:", error);
    return NextResponse.json({ error: "Failed to load dashboard summary" }, { status: 500 });
  }
}