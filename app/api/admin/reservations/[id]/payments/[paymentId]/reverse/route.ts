import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { reverseReservationPayment } from "@/lib/services/payments";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string; paymentId: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const { id, paymentId } = await context.params;
    return NextResponse.json(
      await reverseReservationPayment(ctx.client!, ctx.db!, id, paymentId, await request.json(), { uid: ctx.admin!.uid })
    );
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
