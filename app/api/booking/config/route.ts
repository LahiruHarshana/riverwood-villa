import { NextResponse } from "next/server";
import { isDomainError } from "@/lib/domain/errors";
import { getMongoDb } from "@/lib/mongodb";
import { getPublicBookingConfig } from "@/lib/services/public-booking";

export const runtime = "nodejs";

export async function GET() {
  try {
    const db = await getMongoDb();
    const config = await getPublicBookingConfig(db);
    return NextResponse.json(config);
  } catch (error) {
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("Public booking config failed:", error);
    return NextResponse.json({ error: "Failed to load booking configuration." }, { status: 500 });
  }
}
