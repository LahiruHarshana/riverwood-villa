import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getMongoClient, getMongoDb } from "@/lib/mongodb";
import { runPendingHoldExpiration } from "@/lib/services/pending-holds";

export const runtime = "nodejs";

function extractToken(request: NextRequest): string | null {
  const auth = request.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  const headerSecret = request.headers.get("x-cron-secret");
  return headerSecret ? headerSecret.trim() : null;
}

function isAuthorizedCronRequest(request: NextRequest): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) {
    return { ok: false, status: 503, error: "CRON_SECRET is not configured." };
  }

  const provided = extractToken(request);
  if (!provided) {
    return { ok: false, status: 401, error: "Unauthorized." };
  }

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
    return { ok: false, status: 401, error: "Unauthorized." };
  }

  return { ok: true };
}

async function handleExpirePendingHolds(request: NextRequest) {
  const auth = isAuthorizedCronRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const [client, db] = await Promise.all([getMongoClient(), getMongoDb()]);
    const result = await runPendingHoldExpiration(client, db);
    return NextResponse.json({
      ok: true,
      expiredCount: result.expiredReservationIds.length,
      expiredReservationIds: result.expiredReservationIds,
    });
  } catch (error) {
    console.error("Pending hold expiration cron failed:", error);
    return NextResponse.json({ ok: false, error: "Failed to expire pending holds." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return handleExpirePendingHolds(request);
}

export async function GET(request: NextRequest) {
  return handleExpirePendingHolds(request);
}
