import { NextRequest, NextResponse } from "next/server";
import { reservationErrorResponse, withAdminReservationDb } from "@/lib/api/admin-reservations";
import { retryNotification } from "@/lib/services/notification-outbox";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const ctx = await withAdminReservationDb();
  if (ctx.response) return ctx.response;
  try {
    const { id } = await context.params;
    return NextResponse.json(await retryNotification(ctx.db!, id, await request.json()));
  } catch (error) {
    return reservationErrorResponse(error);
  }
}
