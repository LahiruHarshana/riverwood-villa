import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { loadReservationTimeline } from "@/lib/services/reservation-timeline";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const calendar = await loadReservationTimeline(ctx.db!, Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(calendar);
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
