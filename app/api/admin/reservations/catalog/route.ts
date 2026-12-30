import { NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { getManualBookingCatalog } from "@/lib/services/manual-booking";

export const runtime = "nodejs";

export async function GET() {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    return NextResponse.json(await getManualBookingCatalog(ctx.db!));
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
