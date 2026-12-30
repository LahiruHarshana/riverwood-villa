import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { assignReservationUnits, listEligibleUnits } from "@/lib/services/reservations";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const itemId = request.nextUrl.searchParams.get("itemId") || "";
    return NextResponse.json(await listEligibleUnits(ctx.db!, id, itemId));
  } catch (error) {
    return reservationErrorResponse(error);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    return NextResponse.json(
      await assignReservationUnits(ctx.client!, ctx.db!, id, await request.json(), { uid: ctx.admin!.uid })
    );
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
