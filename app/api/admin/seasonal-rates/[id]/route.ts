import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { getSeasonalRate, setSeasonalRateStatus, updateSeasonalRate } from "@/lib/services/dynamic-pricing";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    return NextResponse.json({ ...(await getSeasonalRate(ctx.db!, id)), publicBookingEnabled: false });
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
    if (body?.lifecycleStatus && Object.keys(body).length <= 3) {
      const season = await setSeasonalRateStatus(ctx.db!, id, body.lifecycleStatus, ctx.admin!.uid, body.version);
      return NextResponse.json({ season, publicBookingEnabled: false });
    }
    const season = await updateSeasonalRate(ctx.db!, id, body, ctx.admin!.uid);
    return NextResponse.json({ season, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
