import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { previewPricing } from "@/lib/services/pricing-preview";

export const runtime = "nodejs";

/** Live wizard preview for a single stay using saved plans. Does not write inventory. */
export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const body = await request.json();
    const preview = await previewPricing(ctx.db!, body);
    return NextResponse.json(preview);
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
