import { NextResponse } from "next/server";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { verifyInventoryV2Indexes } from "@/lib/db/inventory-indexes";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";

export const runtime = "nodejs";

/**
 * Read-only index readiness check for administrators and tooling.
 * Does not create indexes on the connected database.
 */
export async function GET() {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const verification = await verifyInventoryV2Indexes(db);
    return NextResponse.json({
      ready: verification.ok,
      missing: verification.missing,
      remediation:
        "On an isolated development or test database only, run: npm run inventory:indexes:setup (see docs/riverwood-upgrade/phase-05b/INDEX_READINESS.md).",
      productionSafe: true,
    });
  } catch (error) {
    console.error("Index readiness check failed:", error);
    return NextResponse.json({ error: "Failed to verify inventory indexes" }, { status: 500 });
  }
}