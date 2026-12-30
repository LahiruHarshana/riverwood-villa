import { NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { listBookingSettingsHistory } from "@/lib/services/booking-settings";

export const runtime = "nodejs";

export async function GET() {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    return NextResponse.json({ events: await listBookingSettingsHistory(ctx.db!) });
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
