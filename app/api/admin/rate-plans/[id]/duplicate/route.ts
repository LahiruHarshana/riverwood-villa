import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { duplicateRatePlan } from "@/lib/services/rate-plans";

export const runtime = "nodejs";

export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const plan = await duplicateRatePlan(ctx.db!, id, ctx.admin!.uid);
    return NextResponse.json({ plan, publicBookingEnabled: false }, { status: 201 });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
