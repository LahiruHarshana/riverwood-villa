import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { createOccupancyRule, listOccupancyRules } from "@/lib/services/dynamic-pricing";
import { occupancyRuleListQuerySchema } from "@/lib/validation/dynamic-pricing";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const params = occupancyRuleListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const rules = await listOccupancyRules(ctx.db!, params);
    return NextResponse.json({ rules, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const rule = await createOccupancyRule(ctx.db!, await request.json(), ctx.admin!.uid);
    return NextResponse.json({ rule, publicBookingEnabled: false }, { status: 201 });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
