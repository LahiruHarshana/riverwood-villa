import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { listCalendarHistory } from "@/lib/services/calendar";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const events = await listCalendarHistory(ctx.db!, Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json({ events, publicRatePlansActivated: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
