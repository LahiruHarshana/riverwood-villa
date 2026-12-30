import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { previewCalendarCell, removeCalendarOverride, saveCalendarOverride } from "@/lib/services/calendar";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const body = await request.json();
    if (body?.action === "save") {
      const saved = await saveCalendarOverride(ctx.db!, body, ctx.admin!.uid);
      return NextResponse.json(saved);
    }
    if (body?.action === "remove") {
      const removed = await removeCalendarOverride(ctx.db!, body, ctx.admin!.uid);
      return NextResponse.json(removed);
    }
    const preview = await previewCalendarCell(ctx.db!, body);
    return NextResponse.json(preview);
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
