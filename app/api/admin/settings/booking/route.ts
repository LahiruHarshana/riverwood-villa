import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { getBookingSettingsView, saveBookingSettings } from "@/lib/services/booking-settings";

export const runtime = "nodejs";

export async function GET() {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    return NextResponse.json(await getBookingSettingsView(ctx.db!));
  } catch (error) {
    return reservationErrorResponse(error);
  }
}

export async function PUT(request: NextRequest) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    await saveBookingSettings(ctx.db!, await request.json(), {
      uid: ctx.admin!.uid,
      email: ctx.admin!.email,
    });
    return NextResponse.json(await getBookingSettingsView(ctx.db!));
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
