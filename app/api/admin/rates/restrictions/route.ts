import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { createRestriction, listRestrictions } from "@/lib/services/calendar-restrictions";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const restrictions = await listRestrictions(ctx.db!, Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json({ restrictions, publicRatePlansActivated: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const restriction = await createRestriction(ctx.db!, await request.json(), ctx.admin!.uid);
    return NextResponse.json({ restriction, publicRatePlansActivated: false }, { status: 201 });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
