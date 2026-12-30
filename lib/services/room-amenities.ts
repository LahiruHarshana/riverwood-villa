import { ObjectId, type Db } from "mongodb";
import { z } from "zod";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { AMENITY_CATEGORY_ORDER, type RoomAmenityDocument } from "@/lib/domain/amenities/types";
import { amenityMatchesSearch } from "@/lib/admin/amenity-search";
import { normalizeLegacyAmenityLabel } from "@/lib/domain/room-configuration/amenities";

const categorySchema = z.enum(AMENITY_CATEGORY_ORDER);

export const roomAmenityCreateSchema = z.object({
  key: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z][a-z0-9_]*$/),
  displayName: z.string().min(2).max(120),
  category: categorySchema,
  iconId: z.string().max(64).default("sparkles"),
  description: z.string().max(500).optional(),
  displayOrder: z.number().int().min(0).default(0),
  publicVisible: z.boolean().default(true),
});

export const roomAmenityUpdateSchema = roomAmenityCreateSchema.partial().extend({
  active: z.boolean().optional(),
});

function slugKeyFromName(name: string): string {
  return normalizeLegacyAmenityLabel(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

export async function listRoomAmenities(
  db: Db,
  filter?: { category?: string; active?: boolean; search?: string }
): Promise<RoomAmenityDocument[]> {
  const query: Record<string, unknown> = {};
  if (filter?.category) query.category = filter.category;
  if (typeof filter?.active === "boolean") query.active = filter.active;
  const rows = await db
    .collection<RoomAmenityDocument>(COLLECTION_NAMES.roomAmenities)
    .find(query)
    .sort({ displayOrder: 1, displayName: 1 })
    .toArray();
  if (!filter?.search?.trim()) return rows;
  const q = filter.search.trim();
  return rows.filter((r) =>
    amenityMatchesSearch(q, {
      id: r.key,
      label: r.displayName,
      category: r.category,
      key: r.key,
    })
  );
}

export async function createRoomAmenity(db: Db, input: unknown): Promise<RoomAmenityDocument> {
  const data = roomAmenityCreateSchema.parse(input);
  const key = data.key || slugKeyFromName(data.displayName);
  const existing = await db.collection(COLLECTION_NAMES.roomAmenities).findOne({ key });
  if (existing) {
    throw new DomainError("CONFIGURATION_CONFLICT", "An amenity with this key already exists.");
  }
  const now = new Date();
  const doc: RoomAmenityDocument = {
    _id: new ObjectId(),
    key,
    displayName: data.displayName,
    category: data.category,
    iconId: data.iconId,
    description: data.description,
    displayOrder: data.displayOrder,
    active: true,
    publicVisible: data.publicVisible,
    usageCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  await db.collection(COLLECTION_NAMES.roomAmenities).insertOne(doc);
  return doc;
}

export async function updateRoomAmenity(db: Db, id: string, input: unknown): Promise<RoomAmenityDocument> {
  const data = roomAmenityUpdateSchema.parse(input);
  const _id = new ObjectId(id);
  const current = await db.collection<RoomAmenityDocument>(COLLECTION_NAMES.roomAmenities).findOne({ _id });
  if (!current) throw new DomainError("NOT_FOUND", "Amenity not found.");
  if (data.key && data.key !== current.key) {
    const clash = await db.collection(COLLECTION_NAMES.roomAmenities).findOne({ key: data.key, _id: { $ne: _id } });
    if (clash) throw new DomainError("CONFIGURATION_CONFLICT", "An amenity with this key already exists.");
  }
  const update: Partial<RoomAmenityDocument> = {
    ...data,
    updatedAt: new Date(),
  };
  if (data.active === false) update.archivedAt = new Date();
  const updateDoc: Record<string, unknown> = { $set: update };
  if (data.active === true) updateDoc.$unset = { archivedAt: "" };
  const result = await db.collection<RoomAmenityDocument>(COLLECTION_NAMES.roomAmenities).findOneAndUpdate(
    { _id },
    updateDoc,
    { returnDocument: "after" }
  );
  if (!result) throw new DomainError("NOT_FOUND", "Amenity not found.");
  return result;
}

export async function archiveRoomAmenity(db: Db, id: string): Promise<RoomAmenityDocument> {
  return updateRoomAmenity(db, id, { active: false });
}

export async function restoreRoomAmenity(db: Db, id: string): Promise<RoomAmenityDocument> {
  return updateRoomAmenity(db, id, { active: true });
}