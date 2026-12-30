import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { deactivateRatePlan } from "@/lib/services/rate-plans";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as { version?: number };
    const plan = await deactivateRatePlan(ctx.db!, id, ctx.admin!.uid, body.version);
    return NextResponse.json({ plan, publicBookingEnabled: false });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
