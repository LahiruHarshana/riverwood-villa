import { NextRequest, NextResponse } from "next/server";
import { ratePlanErrorResponse, withAdminDb } from "@/lib/api/admin-rate-plans";
import { countInventoryWrites, previewPricing } from "@/lib/services/pricing-preview";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ctx = await withAdminDb();
  if (ctx.response) return ctx.response;
  try {
    const before = await countInventoryWrites(ctx.db!);
    const body = await request.json();
    const preview = await previewPricing(ctx.db!, body);
    const after = await countInventoryWrites(ctx.db!);
    return NextResponse.json({
      ...preview,
      inventoryWrites: {
        bookings: after.bookings - before.bookings,
        roomBlocks: after.roomBlocks - before.roomBlocks,
        inventoryNights: after.inventoryNights - before.inventoryNights,
        payments: after.payments - before.payments,
        reservationItems: after.reservationItems - before.reservationItems,
      },
    });
  } catch (error) {
    return ratePlanErrorResponse(error);
  }
}
