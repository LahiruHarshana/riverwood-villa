import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";
import { getVillaConfiguration, upsertVillaConfiguration } from "@/lib/services/villa-inventory";
import { villaConfigurationSchema } from "@/lib/validation/inventory";
import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { listRoomUnits } from "@/lib/services/room-units";
import { summarizePhysicalUnits } from "@/lib/inventory/unit-counts";

export const runtime = "nodejs";

function serializeVilla(config: NonNullable<Awaited<ReturnType<typeof getVillaConfiguration>>>) {
  return {
    id: config._id.toString(),
    name: config.name,
    slug: config.slug,
    publicDisplayName: config.publicDisplayName,
    description: config.description,
    enabled: config.enabled,
    includedUnitIds: (config.includedUnitIds || []).map((id) => id.toString()),
    excludedUnitIds: (config.excludedUnitIds || []).map((id) => id.toString()),
    maxGuests: config.maxGuests,
    maxAdults: config.maxAdults,
    maxChildren: config.maxChildren,
    maxInfants: config.maxInfants,
    configurationVersion: config.configurationVersion,
    mappingApproved: config.mappingApproved,
    updatedAt: (config.updatedAt || config.createdAt || new Date(0)).toISOString(),
  };
}

export async function GET() {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const config = await getVillaConfiguration(db);
    const units = await listRoomUnits(db);
    const counts = summarizePhysicalUnits(units);
    return NextResponse.json({
      configuration: config ? serializeVilla(config) : null,
      inventorySummary: {
        totalConfigured: counts.configured,
        inService: counts.inService,
        outOfService: counts.outOfService,
        archived: counts.archived,
      },
      publicActivationEnabled: false,
    });
  } catch (error) {
    console.error("Get villa configuration failed:", error);
    return NextResponse.json({ error: "Failed to load villa configuration" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();
    const db = await getMongoDb();
    const body = villaConfigurationSchema.parse(await request.json());
    if (body.enabled && !isInventoryV2Enabled()) {
      return NextResponse.json(
        {
          error: "Public entire-villa activation stays disabled while Inventory V2 is off.",
          code: "FEATURE_DISABLED",
        },
        { status: 503 }
      );
    }
    const saved = await upsertVillaConfiguration(db, { ...body, enabled: false, mappingApproved: false }, admin.uid);
    return NextResponse.json({ configuration: serializeVilla(saved) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json({ error: error.message, code: error.code, details: error.details }, { status: error.httpStatus });
    }
    console.error("Update villa configuration failed:", error);
    return NextResponse.json({ error: "Failed to save villa configuration" }, { status: 500 });
  }
}