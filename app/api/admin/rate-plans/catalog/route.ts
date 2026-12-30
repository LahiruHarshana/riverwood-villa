import { NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { getRatePlanCatalog } from "@/lib/services/rate-plans";

export const runtime = "nodejs";

export async function GET() {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const catalog = await getRatePlanCatalog(ctx.db!);
    return NextResponse.json(catalog);
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
