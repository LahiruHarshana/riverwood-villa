import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { setVillaBasePrice } from "@/lib/services/rate-plans";
import { villaBasePriceSchema } from "@/lib/validation/rate-plans";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const body = villaBasePriceSchema.parse(await request.json());
    const catalog = await setVillaBasePrice(ctx.db!, body, ctx.admin!.uid);
    return NextResponse.json(catalog);
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
