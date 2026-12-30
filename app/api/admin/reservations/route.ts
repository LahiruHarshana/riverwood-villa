import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { createManualBooking, notifyManualBookingCreated, previewManualBooking } from "@/lib/services/manual-booking";
import { listReservations } from "@/lib/services/reservations";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const result = await listReservations(ctx.db!, request.nextUrl.searchParams, { paginate: true });
    return NextResponse.json(result);
  } catch (error) {
    return reservationErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const body = await request.json();
    if (body?.preview === true) {
      return NextResponse.json(await previewManualBooking(ctx.db!, body));
    }
    const created = await createManualBooking(ctx.client!, ctx.db!, body, { uid: ctx.admin!.uid });
    const bookingId = created.booking?.id || created.reservation?.id;
    const notification = bookingId
      ? await notifyManualBookingCreated(ctx.db!, String(bookingId), String(created.reservation?.status || "pending"))
      : { attempted: false, delivered: false, reason: "Notification delivery is separate from reservation creation." };
    return NextResponse.json({ ...created, notification }, { status: 201 });
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
