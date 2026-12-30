import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { listReservations } from "@/lib/services/reservations";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;

  try {
    const result = await listReservations(ctx.db!, request.nextUrl.searchParams, { paginate: false });
    return NextResponse.json({
      bookings: result.bookings,
      reservations: result.reservations,
      total: result.total,
    });
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
