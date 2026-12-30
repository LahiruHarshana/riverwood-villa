import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { getRatePlanDetail, updateRatePlan } from "@/lib/services/rate-plans";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const detail = await getRatePlanDetail(ctx.db!, id);
    return NextResponse.json({ ...detail, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const body = await request.json();
    const plan = await updateRatePlan(ctx.db!, id, body, ctx.admin!.uid);
    return NextResponse.json({ plan, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
