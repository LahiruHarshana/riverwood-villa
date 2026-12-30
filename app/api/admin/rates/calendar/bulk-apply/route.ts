import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { applyBulkUpdate } from "@/lib/services/calendar";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const result = await applyBulkUpdate(ctx.db!, await request.json(), ctx.admin!.uid);
    return NextResponse.json(result);
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
