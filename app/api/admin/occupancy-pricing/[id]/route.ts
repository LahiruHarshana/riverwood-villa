import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { getOccupancyRule, updateOccupancyRule } from "@/lib/services/dynamic-pricing";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    return NextResponse.json({ ...(await getOccupancyRule(ctx.db!, id)), publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const rule = await updateOccupancyRule(ctx.db!, id, body, ctx.admin!.uid);
    return NextResponse.json({ rule, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
