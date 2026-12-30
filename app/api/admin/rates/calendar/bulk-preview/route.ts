import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { previewBulkUpdate } from "@/lib/services/calendar";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const preview = await previewBulkUpdate(ctx.db!, await request.json());
    return NextResponse.json(preview);
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
