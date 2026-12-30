import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { updateRestriction } from "@/lib/services/calendar-restrictions";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const restriction = await updateRestriction(ctx.db!, id, await request.json(), ctx.admin!.uid);
    return NextResponse.json({ restriction, publicRatePlansActivated: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
