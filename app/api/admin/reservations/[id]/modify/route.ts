import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { applyReservationModification, previewReservationModification } from "@/lib/services/reservations";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const body = await request.json();
    if (body?.preview === true) {
      return NextResponse.json(await previewReservationModification(ctx.db!, id, body));
    }
    return NextResponse.json(
      await applyReservationModification(ctx.client!, ctx.db!, id, body, { uid: ctx.admin!.uid })
    );
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
