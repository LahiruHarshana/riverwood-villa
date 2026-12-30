import type { RoomLifecycleStatus } from "@/lib/domain/rooms/types";

/**
 * Centralized public visibility rules.
 *
 * Legacy (no lifecycleStatus): isAvailable !== false AND (status === "active" OR status unset)
 * Explicit lifecycle: only "published" is public.
 */
type PublicationFields = {
  lifecycleStatus?: RoomLifecycleStatus | string;
  isAvailable?: boolean;
  status?: string;
};

export function resolveLifecycleStatus(room: PublicationFields): RoomLifecycleStatus {
  if (room.lifecycleStatus === "draft" || room.lifecycleStatus === "published" || room.lifecycleStatus === "unpublished" || room.lifecycleStatus === "archived") {
    return room.lifecycleStatus;
  }
  if (room.lifecycleStatus) return "unpublished";

  if (room.isAvailable === false || (room.status && room.status !== "active")) {
    return "unpublished";
  }
  return "published";
}

export function isRoomPubliclyVisible(room: PublicationFields): boolean {
  const lifecycle = resolveLifecycleStatus(room);

  if (lifecycle === "draft" || lifecycle === "unpublished" || lifecycle === "archived") {
    return false;
  }

  // published (explicit or inferred legacy)
  if (room.lifecycleStatus === "published") return true;

  // Legacy path without lifecycleStatus
  if (!room.lifecycleStatus) {
    if (room.isAvailable === false) return false;
    if (room.status && room.status !== "active") return false;
    return true;
  }

  return lifecycle === "published";
}

/** Mongo filter fragment for public room queries (legacy-compatible). */
export function publicRoomsMongoFilter(): Record<string, unknown> {
  return {
    $and: [
      {
        $or: [
          { lifecycleStatus: "published" },
          {
            lifecycleStatus: { $exists: false },
            isAvailable: true,
            $or: [{ status: "active" }, { status: { $exists: false } }, { status: null }],
          },
        ],
      },
      { lifecycleStatus: { $nin: ["draft", "unpublished", "archived"] } },
    ],
  };
}
