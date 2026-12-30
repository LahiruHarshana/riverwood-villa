import type { Db } from "mongodb";
import { roomsCollectionName } from "@/lib/db/collections";
import { isRoomPubliclyVisible, publicRoomsMongoFilter } from "@/lib/domain/rooms/publication";
import type { RoomTypeDocument } from "@/lib/domain/rooms/types";

export async function listPublicRoomTypes(db: Db): Promise<RoomTypeDocument[]> {
  const rooms = (await db
    .collection(roomsCollectionName())
    .find(publicRoomsMongoFilter())
    .sort({ sortOrder: 1, pricePerNight: 1, createdAt: -1 })
    .toArray()) as RoomTypeDocument[];

  // Defense in depth — apply the same function used elsewhere
  return rooms.filter((room) => isRoomPubliclyVisible(room));
}

export async function getPublicRoomTypeBySlug(db: Db, slug: string): Promise<RoomTypeDocument | null> {
  const room = (await db.collection(roomsCollectionName()).findOne({ slug })) as RoomTypeDocument | null;
  if (!room) return null;
  if (!isRoomPubliclyVisible(room)) return null;
  return room;
}

/**
 * Future: enforce unique slug on new writes. Do not create a unique index on unverified
 * legacy data until a reconciliation report confirms zero duplicates.
 */
export async function assertSlugAvailableForWrite(
  db: Db,
  slug: string,
  excludeRoomId?: string
): Promise<{ ok: boolean; conflictId?: string }> {
  const filter: Record<string, unknown> = { slug };
  if (excludeRoomId) {
    const { ObjectId } = await import("mongodb");
    if (ObjectId.isValid(excludeRoomId)) {
      filter._id = { $ne: new ObjectId(excludeRoomId) };
    }
  }

  const existing = await db.collection(roomsCollectionName()).findOne(filter);
  if (!existing) return { ok: true };
  return { ok: false, conflictId: String(existing._id) };
}
