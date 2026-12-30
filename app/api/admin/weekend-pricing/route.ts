import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { getWeekendPricing, saveWeekendPricing } from "@/lib/services/dynamic-pricing";

export const runtime = "nodejs";

export async function GET() {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    return NextResponse.json({ ...(await getWeekendPricing(ctx.db!)), publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}

export async function PUT(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const weekend = await saveWeekendPricing(ctx.db!, await request.json(), ctx.admin!.uid);
    return NextResponse.json({ weekend, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
