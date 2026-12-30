import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { archiveRestriction } from "@/lib/services/calendar-restrictions";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const restriction = await archiveRestriction(ctx.db!, id, ctx.admin!.uid, body?.version);
    return NextResponse.json({ restriction, publicRatePlansActivated: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
