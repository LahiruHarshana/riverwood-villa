import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { previewSavedBookingSettings } from "@/lib/services/booking-settings";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    return NextResponse.json(await previewSavedBookingSettings(ctx.db!, await request.json()));
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
