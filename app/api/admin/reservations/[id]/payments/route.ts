import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { getPaymentLedger, recordReservationPayment } from "@/lib/services/payments";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    return NextResponse.json(await getPaymentLedger(ctx.db!, id));
  } catch (error) {
    return reservationErrorResponse(error);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    return NextResponse.json(await recordReservationPayment(ctx.client!, ctx.db!, id, await request.json(), { uid: ctx.admin!.uid }), {
      status: 201,
    });
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
