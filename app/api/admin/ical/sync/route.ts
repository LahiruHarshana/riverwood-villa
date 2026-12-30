import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isDomainError } from "@/lib/domain/errors";
import { getMongoClient, getMongoDb } from "@/lib/mongodb";
import { syncIcalCalendars } from "@/lib/services/ical-sync";

export const runtime = "nodejs";

const syncRequestSchema = z
  .object({
    dryRun: z.boolean().optional().default(false),
    targetType: z.enum(["unit", "room"]).optional(),
    targetId: z.string().min(1).optional(),
  })
  .optional()
  .default({ dryRun: false });

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    const rawBody = await request.text();
    const parsedBody = rawBody ? JSON.parse(rawBody) : {};
    const input = syncRequestSchema.parse(parsedBody);

    const [client, db] = await Promise.all([getMongoClient(), getMongoDb()]);
    const summary = await syncIcalCalendars(client, db, {
      dryRun: input.dryRun,
      targetType: input.targetType,
      targetId: input.targetId,
    });

    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed." }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("Admin iCal sync failed:", error);
    return NextResponse.json({ error: "Failed to run iCal sync." }, { status: 500 });
  }
}
