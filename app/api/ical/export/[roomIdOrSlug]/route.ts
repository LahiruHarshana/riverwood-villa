import { NextRequest, NextResponse } from "next/server";
import { getMongoDb } from "@/lib/mongodb";
import {
  buildIcalExportBody,
  resolveIcalExportTarget,
  verifyIcalExportToken,
} from "@/lib/services/ical-sync";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ roomIdOrSlug: string }> }
) {
  const { roomIdOrSlug } = await context.params;
  const providedToken = request.nextUrl.searchParams.get("token");

  try {
    const db = await getMongoDb();
    const target = await resolveIcalExportTarget(db, roomIdOrSlug);
    if (!target || !target.exportToken) {
      return NextResponse.json({ error: "Calendar feed not found." }, { status: 404 });
    }

    if (!verifyIcalExportToken(target.exportToken, providedToken)) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await buildIcalExportBody(db, target);
    const filename = `${target.slug.replace(/[^a-z0-9-_]/gi, "-") || "calendar"}.ics`;

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("iCal export failed:", error);
    return NextResponse.json({ error: "Failed to export calendar." }, { status: 500 });
  }
}
