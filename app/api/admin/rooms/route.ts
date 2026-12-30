import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { isNextResponse, requireAdminOrResponse } from "@/lib/auth/admin-session";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { summarizePhysicalUnits } from "@/lib/inventory/unit-counts";
import { ensureMongoIndexes, getMongoDb } from "@/lib/mongodb";

export const runtime = "nodejs";

const roomSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1),
  description: z.string().min(1),
  pricePerNight: z.number().min(0),
  maxGuests: z.number().int().min(1),
  bedrooms: z.number().int().min(1),
  bathrooms: z.number().int().min(1),
  amenities: z.array(z.string()).default([]),
  images: z.array(z.string()).default([]),
  isAvailable: z.boolean().default(true),
});

type RoomDocument = z.infer<typeof roomSchema> & {
  _id: ObjectId;
  currency?: string;
  shortDescription?: string;
  sortOrder?: number;
  status?: string;
  createdAt?: Date;
  updatedAt?: Date;
  lifecycleStatus?: string;
  wizardStep?: number;
  configurationComplete?: boolean;
  schemaVersion?: number;
  version?: number;
};

function serializeRoom(
  room: RoomDocument,
  unitStats?: { totalUnits: number; inServiceUnits: number }
) {
  return {
    id: room._id.toString(),
    name: room.name || "Room",
    slug: room.slug || room._id.toString(),
    description: room.description || "",
    shortDescription: room.shortDescription || room.description || "",
    pricePerNight: Number(room.pricePerNight || 0),
    currency: room.currency || process.env.NEXT_PUBLIC_BOOKING_CURRENCY || "USD",
    maxGuests: Number(room.maxGuests || 1),
    bedrooms: Number(room.bedrooms || 1),
    bathrooms: Number(room.bathrooms || 1),
    amenities: Array.isArray(room.amenities) ? room.amenities : [],
    images: Array.isArray(room.images) ? room.images : [],
    isAvailable: room.isAvailable !== false,
    status: room.status || "active",
    sortOrder: Number(room.sortOrder || 0),
    lifecycleStatus: room.lifecycleStatus || (room.isAvailable !== false ? "published" : "unpublished"),
    wizardStep: room.wizardStep,
    configurationComplete: room.configurationComplete,
    createdAt: room.createdAt?.toISOString() || new Date(0).toISOString(),
    totalPhysicalUnits: unitStats?.totalUnits ?? 0,
    inServicePhysicalUnits: unitStats?.inServiceUnits ?? 0,
    inventorySetupState:
      (unitStats?.inServiceUnits ?? 0) > 0
        ? "configured"
        : room.lifecycleStatus === "published"
          ? "mapping_required"
          : "not_configured",
  };
}

export async function GET() {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();

    const db = await getMongoDb();
    const collectionName = process.env.MONGODB_ROOMS_COLLECTION || "rooms";
    const rooms = await db
      .collection<RoomDocument>(collectionName)
      .find({})
      .sort({ sortOrder: 1, createdAt: -1 })
      .toArray();

    const unitDocs = await db
      .collection<{ roomTypeId: ObjectId; operationalStatus?: string }>(COLLECTION_NAMES.roomUnits)
      .find({}, { projection: { roomTypeId: 1, operationalStatus: 1 } })
      .toArray();
    const grouped = new Map<string, { operationalStatus?: string }[]>();
    for (const unit of unitDocs) {
      const key = unit.roomTypeId?.toString?.() ?? "";
      const list = grouped.get(key) ?? [];
      list.push(unit);
      grouped.set(key, list);
    }
    const statsByRoom = new Map(
      [...grouped.entries()].map(([id, units]) => {
        const summary = summarizePhysicalUnits(units);
        return [id, { totalUnits: summary.configured, inServiceUnits: summary.inService }] as const;
      })
    );

    return NextResponse.json({
      rooms: rooms.map((room) => serializeRoom(room, statsByRoom.get(room._id.toString()))),
    });
  } catch (error) {
    console.error("Admin rooms lookup failed:", error);
    return NextResponse.json({ error: "Failed to load rooms" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const admin = await requireAdminOrResponse();
  if (isNextResponse(admin)) return admin;

  try {
    await ensureMongoIndexes();

    const data = roomSchema.parse(await request.json());
    const now = new Date();
    const db = await getMongoDb();
    const collectionName = process.env.MONGODB_ROOMS_COLLECTION || "rooms";
    const document = {
      ...data,
      currency: process.env.NEXT_PUBLIC_BOOKING_CURRENCY || "USD",
      status: data.isAvailable ? "active" : "inactive",
      lifecycleStatus: data.isAvailable ? "published" : "unpublished",
      schemaVersion: 2,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };

    const result = await db.collection(collectionName).insertOne(document);
    const room = await db.collection<RoomDocument>(collectionName).findOne({ _id: result.insertedId });

    return NextResponse.json({ room: room ? serializeRoom(room) : null }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }

    console.error("Admin room creation failed:", error);
    return NextResponse.json({ error: "Failed to create room" }, { status: 500 });
  }
}
