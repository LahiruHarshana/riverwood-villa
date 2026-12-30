import { NextRequest, NextResponse } from "next/server";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import {
  loadWizardState,
  publishRoomFromWizard,
  saveRoomWizardDraft,
} from "@/lib/services/room-wizard-persistence";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ roomId: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const { roomId } = await context.params;
    const db = await getMongoDb();
    const state = await loadWizardState(db, roomId);
    if (!state.room) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }
    return NextResponse.json({
      roomId,
      lifecycleStatus: state.room.lifecycleStatus || "draft",
      merged: state.merged,
      hasUnpublishedDraft: Boolean(state.draft),
      version: state.merged?.version || 1,
      lastSavedAt: state.draft?.updatedAt?.toISOString() || state.room.updatedAt?.toISOString(),
    });
  } catch (error) {
    console.error("Room wizard load failed:", error);
    return NextResponse.json({ error: "Failed to load wizard" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const { roomId } = await context.params;
    const body = (await request.json()) as { payload?: unknown; expectedVersion?: number };
    const db = await getMongoDb();
    const result = await saveRoomWizardDraft(db, {
      roomId,
      payload: body.payload,
      expectedVersion: body.expectedVersion,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("Room wizard save failed:", error);
    return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const { roomId } = await context.params;
    const body = (await request.json()) as { action?: string; payload?: unknown; expectedVersion?: number };
    if (body.action !== "publish") {
      return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
    }
    const db = await getMongoDb();
    const result = await publishRoomFromWizard(db, roomId, {
      payload: body.payload,
      expectedVersion: body.expectedVersion,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("Room wizard publish failed:", error);
    return NextResponse.json({ error: "Failed to publish room" }, { status: 500 });
  }
}