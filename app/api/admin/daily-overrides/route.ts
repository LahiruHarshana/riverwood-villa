import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { listDailyRates, removeDailyOverride, saveDailyOverride } from "@/lib/services/dynamic-pricing";
import { dailyRateListQuerySchema } from "@/lib/validation/dynamic-pricing";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const params = dailyRateListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const overrides = await listDailyRates(ctx.db!, params);
    return NextResponse.json({ overrides, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const overrides = await saveDailyOverride(ctx.db!, await request.json(), ctx.admin!.uid);
    return NextResponse.json({ overrides, publicBookingEnabled: false }, { status: 201 });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const result = await removeDailyOverride(ctx.db!, await request.json(), ctx.admin!.uid);
    return NextResponse.json({ ...result, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
