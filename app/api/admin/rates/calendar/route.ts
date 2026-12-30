import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { loadCalendar } from "@/lib/services/calendar";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const calendar = await loadCalendar(ctx.db!, Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(calendar);
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
