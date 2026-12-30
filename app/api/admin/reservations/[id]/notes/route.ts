import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { appendReservationNote } from "@/lib/services/reservations";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Request body is required.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    return NextResponse.json(await appendReservationNote(ctx.db!, id, body, { uid: ctx.admin!.uid }));
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
