import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { createRatePlan, listRatePlans, summarizeRatePlans } from "@/lib/services/rate-plans";
import { ratePlanListQuerySchema } from "@/lib/validation/rate-plans";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const params = ratePlanListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const [plans, summary] = await Promise.all([
      listRatePlans(ctx.db!, {
        search: params.search,
        roomTypeId: params.roomTypeId,
        entireVilla: params.entireVilla,
        lifecycleStatus: params.lifecycleStatus,
        currency: params.currency,
        pricingMode: params.pricingMode,
        mealPlan: params.mealPlan,
        cancellationType: params.cancellationType,
      }),
      summarizeRatePlans(ctx.db!),
    ]);
    return NextResponse.json({
      plans,
      summary,
      configurationOnly: true,
      publicBookingEnabled: false,
    });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const body = await request.json();
    const plan = await createRatePlan(ctx.db!, body, ctx.admin!.uid);
    return NextResponse.json({ plan, publicBookingEnabled: false }, { status: 201 });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
