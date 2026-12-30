import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { createSeasonalRate, listSeasonalRates } from "@/lib/services/dynamic-pricing";
import { seasonalRateListQuerySchema } from "@/lib/validation/dynamic-pricing";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const params = seasonalRateListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const seasons = await listSeasonalRates(ctx.db!, params);
    return NextResponse.json({ seasons, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const season = await createSeasonalRate(ctx.db!, await request.json(), ctx.admin!.uid);
    return NextResponse.json({ season, publicBookingEnabled: false }, { status: 201 });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
