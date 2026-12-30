import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { getReservationDetail, transitionReservation } from "@/lib/services/reservations";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";

export const runtime = "nodejs";

const statusSchema = z.object({
  status: z.enum(["confirmed", "cancelled"]),
});

type RouteContext = { params: Promise<{ id: string }> };

async function getBookingId(context: RouteContext) {
  const { id } = await context.params;
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  const bookingId = await getBookingId(context);

  if (!bookingId) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  try {
    await ensureMongoIndexes();

    const db = await getMongoDb();
    const booking = await db.collection("bookings").findOne({ _id: bookingId });

    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    if (booking.status !== "cancelled") {
      return NextResponse.json({ error: "Only cancelled bookings can be removed" }, { status: 400 });
    }

    await db.collection("bookings").deleteOne({ _id: bookingId });
    await db.collection("roomBlocks").deleteMany({ bookingId: bookingId.toString() });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin booking deletion failed:", error);
    return NextResponse.json({ error: "Failed to remove booking" }, { status: 500 });
  }
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;

  const { id } = await context.params;
  try {
    const detail = await getReservationDetail(ctx.db!, id);
    return NextResponse.json({ booking: detail.booking, reservation: detail.reservation, events: detail.events });
  } catch (error) {
    return reservationErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;

  const { id } = await context.params;
  try {
    const { status } = statusSchema.parse(await request.json());
    const detail = await transitionReservation(
      ctx.client!,
      ctx.db!,
      id,
      { status, confirm: status === "cancelled" },
      { uid: ctx.admin!.uid }
    );
    return NextResponse.json({ booking: detail.booking, reservation: detail.reservation });
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
