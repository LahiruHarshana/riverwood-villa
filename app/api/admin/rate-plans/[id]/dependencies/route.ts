import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { getRatePlanDependencies } from "@/lib/services/rate-plans";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const dependencies = await getRatePlanDependencies(ctx.db!, id);
    return NextResponse.json(dependencies);
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
