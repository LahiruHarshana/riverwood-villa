import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { normalizeMappingApprovalStatus } from "@/lib/admin/inventory-mapping-ui";
import { listRoomUnits } from "@/lib/services/room-units";
import { initializeBookingSettings } from "@/lib/services/booking-settings";
import { z } from "zod";

const APPROVAL_STATUS_VALUES = ["unmapped", "draft", "needs_review", "approved"] as const;

export const inventoryMappingPatchSchema = z.object({
  roomTypeId: z.string().min(1),
  proposedUnitIds: z.array(z.string().min(1)),
  approvalStatus: z.enum(["draft", "needs_review", "approved"]),
  mappingVersion: z.number().int().min(0),
  notes: z.string().max(2000).optional(),
});

export type InventoryMappingRow = {
  roomTypeId: string;
  roomName: string;
  slug: string;
  lifecycleStatus?: string;
  bookingCount: number;
  activeLegacyBlocks: number;
  configuredUnits: number;
  proposedUnitIds: string[];
  approvalStatus: "unmapped" | "draft" | "needs_review" | "approved" | "unknown";
  conflictCount: number;
  mappingVersion: number;
  approvedAt?: string;
  approvedBy?: string;
  history?: Array<{ mappingVersion?: number; approvalStatus?: string; actorUid?: string; at?: string; reason?: string }>;
};

export async function getInventoryMappingReport(db: Db): Promise<InventoryMappingRow[]> {
  const rooms = await db
    .collection(roomsCollectionName())
    .find({})
    .project({ name: 1, slug: 1, lifecycleStatus: 1, inventoryMapping: 1, inventoryMappingHistory: 1 })
    .toArray();

  const units = await listRoomUnits(db);
  const unitsByType = new Map<string, string[]>();
  for (const unit of units) {
    const key = unit.roomTypeId.toString();
    const list = unitsByType.get(key) ?? [];
    list.push(unit._id.toString());
    unitsByType.set(key, list);
  }

  const bookingCounts = await db
    .collection(COLLECTION_NAMES.bookings)
    .aggregate<{ _id: ObjectId; count: number }>([
      { $match: { status: { $in: ["pending", "confirmed", "checked_in", "checked_out", "cancelled"] } } },
      { $group: { _id: "$roomId", count: { $sum: 1 } } },
    ])
    .toArray();

  const countByRoom = new Map(
    bookingCounts.map((row) => [row._id?.toString?.() ?? String(row._id), row.count])
  );

  const blockCounts = await db
    .collection(COLLECTION_NAMES.roomBlocks)
    .aggregate<{ _id: ObjectId; count: number }>([
      { $match: { active: true } },
      { $group: { _id: "$roomId", count: { $sum: 1 } } },
    ])
    .toArray();

  const blocksByRoom = new Map(
    blockCounts.map((row) => [row._id?.toString?.() ?? String(row._id), row.count])
  );

  const assignedUnits = new Map<string, string[]>();
  for (const room of rooms) {
    const mapping = room.inventoryMapping as
      | { proposedUnitIds?: ObjectId[]; approvalStatus?: string }
      | undefined;
    for (const id of mapping?.proposedUnitIds ?? []) {
      const key = id.toString();
      const owners = assignedUnits.get(key) ?? [];
      owners.push(room._id.toString());
      assignedUnits.set(key, owners);
    }
  }
  const unitsById = new Map(units.map((unit) => [unit._id.toString(), unit]));

  return rooms.map((room) => {
    const roomId = room._id.toString();
    const mapping = room.inventoryMapping as
      | {
          proposedUnitIds?: ObjectId[];
          approvalStatus?: InventoryMappingRow["approvalStatus"];
          mappingVersion?: number;
        }
      | undefined;

    const proposedUnitIds = (mapping?.proposedUnitIds ?? []).map((id) => id.toString());
    let conflictCount = 0;
    for (const unitId of proposedUnitIds) {
      const owners = assignedUnits.get(unitId) ?? [];
      if (owners.some((owner) => owner !== roomId)) conflictCount++;
      const unit = unitsById.get(unitId);
      if (!unit || unit.roomTypeId.toString() !== roomId) conflictCount++;
    }

    const configuredUnits = units.filter(
      (unit) => unit.roomTypeId.toString() === roomId && unit.operationalStatus !== "archived"
    ).length;
    let approvalStatus: InventoryMappingRow["approvalStatus"];
    if (mapping?.approvalStatus) {
      const normalized = normalizeMappingApprovalStatus(mapping.approvalStatus);
      approvalStatus =
        normalized === "unknown"
          ? "needs_review"
          : (normalized as InventoryMappingRow["approvalStatus"]);
    } else {
      approvalStatus = proposedUnitIds.length ? "draft" : configuredUnits ? "needs_review" : "unmapped";
    }
    if (!APPROVAL_STATUS_VALUES.includes(approvalStatus as (typeof APPROVAL_STATUS_VALUES)[number])) {
      approvalStatus = "needs_review";
    }

    return {
      roomTypeId: roomId,
      roomName: String(room.name ?? "Room"),
      slug: String(room.slug ?? roomId),
      lifecycleStatus: room.lifecycleStatus as string | undefined,
      bookingCount: countByRoom.get(roomId) ?? 0,
      activeLegacyBlocks: blocksByRoom.get(roomId) ?? 0,
      configuredUnits,
      proposedUnitIds,
      approvalStatus,
      conflictCount,
      mappingVersion: mapping?.mappingVersion ?? 0,
      approvedAt: (mapping as { approvedAt?: Date } | undefined)?.approvedAt?.toISOString?.(),
      approvedBy: (mapping as { approvedBy?: string } | undefined)?.approvedBy,
      history: Array.isArray(room.inventoryMappingHistory)
        ? (room.inventoryMappingHistory as Array<{ mappingVersion?: number; approvalStatus?: string; actorUid?: string; at?: Date; reason?: string }>).map(
            (entry) => ({
              mappingVersion: entry.mappingVersion,
              approvalStatus: entry.approvalStatus,
              actorUid: entry.actorUid,
              at: entry.at instanceof Date ? entry.at.toISOString() : undefined,
              reason: entry.reason,
            })
          )
        : [],
    };
  });
}

function isRetiredListing(row: Pick<InventoryMappingRow, "lifecycleStatus">): boolean {
  return row.lifecycleStatus === "archived";
}

export async function validateInventoryMapping(db: Db): Promise<{
  rows: InventoryMappingRow[];
  orphanBookings: number;
  duplicateAssignments: number;
  unmappedListings: number;
}> {
  const rows = await getInventoryMappingReport(db);
  const activeRows = rows.filter((row) => !isRetiredListing(row));
  const unitOwners = new Map<string, string>();
  let duplicateAssignments = 0;

  for (const row of activeRows) {
    for (const unitId of row.proposedUnitIds) {
      if (unitOwners.has(unitId)) duplicateAssignments++;
      else unitOwners.set(unitId, row.roomTypeId);
    }
  }

  const unmappedListings = activeRows.filter(
    (r) => r.approvalStatus !== "approved" && r.bookingCount > 0
  ).length;

  const orphanBookings = activeRows.filter((r) => r.bookingCount > 0 && r.proposedUnitIds.length === 0).length;

  return { rows, orphanBookings, duplicateAssignments, unmappedListings };
}

export function mappingApprovalIsComplete(report: {
  rows: InventoryMappingRow[];
  orphanBookings: number;
  duplicateAssignments: number;
}): boolean {
  if (!report.rows.length) return false;
  if (report.orphanBookings > 0 || report.duplicateAssignments > 0) return false;
  return report.rows.every((row) => {
    if (isRetiredListing(row)) return true;
    const requiresApproval = row.configuredUnits > 0 || row.bookingCount > 0 || row.activeLegacyBlocks > 0;
    if (!requiresApproval) return true;
    return row.approvalStatus === "approved" && row.proposedUnitIds.length > 0 && row.conflictCount === 0;
  });
}

export async function updateInventoryMapping(
  db: Db,
  input: unknown,
  actorUid?: string
): Promise<InventoryMappingRow> {
  const data = inventoryMappingPatchSchema.parse(input);
  if (!ObjectId.isValid(data.roomTypeId)) {
    throw new DomainError("VALIDATION_ERROR", "Invalid room type id.");
  }

  const roomTypeId = new ObjectId(data.roomTypeId);
  const room = await db.collection(roomsCollectionName()).findOne({ _id: roomTypeId });
  if (!room) throw new DomainError("NOT_FOUND", "Room type not found.");

  const units = await listRoomUnits(db, { roomTypeId: data.roomTypeId });
  const unitIds = new Set(units.map((u) => u._id.toString()));
  for (const proposed of data.proposedUnitIds) {
    if (!unitIds.has(proposed)) {
      throw new DomainError("VALIDATION_ERROR", "Proposed unit must belong to the room type.");
    }
  }

  const current = room.inventoryMapping as { mappingVersion?: number; approvalStatus?: string } | undefined;
  if (data.mappingVersion !== (current?.mappingVersion ?? 0)) {
    throw new DomainError("STALE_VERSION", "Mapping was modified by another process.");
  }

  if (data.approvalStatus === "approved") {
    if (data.proposedUnitIds.length === 0) {
      throw new DomainError("VALIDATION_ERROR", "Cannot approve a mapping with no physical units.");
    }
    const archived = units.filter(
      (unit) => data.proposedUnitIds.includes(unit._id.toString()) && unit.operationalStatus === "archived"
    );
    if (archived.length > 0) {
      throw new DomainError("CONFIGURATION_CONFLICT", "Cannot approve a mapping that includes archived rooms.");
    }
    const others = await getInventoryMappingReport(db);
    const taken = new Set(
      others
        .filter((row) => row.roomTypeId !== data.roomTypeId)
        .flatMap((row) => row.proposedUnitIds)
    );
    if (data.proposedUnitIds.some((unitId) => taken.has(unitId))) {
      throw new DomainError("CONFIGURATION_CONFLICT", "Cannot approve a mapping that still has unit conflicts.");
    }
  }

  const nextVersion = (current?.mappingVersion ?? 0) + 1;
  const proposedObjectIds = data.proposedUnitIds.map((id) => new ObjectId(id));
  const approvedAt = data.approvalStatus === "approved" ? new Date() : undefined;

  await db.collection(roomsCollectionName()).updateOne(
    { _id: roomTypeId },
    {
      $set: {
        inventoryMapping: {
          proposedUnitIds: proposedObjectIds,
          approvalStatus: data.approvalStatus,
          mappingVersion: nextVersion,
          notes: data.notes,
          updatedAt: new Date(),
          updatedBy: actorUid,
          ...(approvedAt ? { approvedAt, approvedBy: actorUid } : {}),
        },
        updatedAt: new Date(),
      },
    }
  );

  const report = await validateInventoryMapping(db);
  const row = report.rows.find((item) => item.roomTypeId === data.roomTypeId);
  if (data.approvalStatus === "approved" && row && row.conflictCount > 0) {
    await db.collection(roomsCollectionName()).updateOne(
      { _id: roomTypeId },
      { $set: { "inventoryMapping.approvalStatus": "needs_review" } }
    );
    throw new DomainError("CONFIGURATION_CONFLICT", "Cannot approve a mapping that still has unit conflicts.");
  }

  await db.collection(roomsCollectionName()).updateOne(
    { _id: roomTypeId },
    {
      $push: {
        inventoryMappingHistory: {
          mappingVersion: nextVersion,
          approvalStatus: data.approvalStatus,
          proposedUnitIds: proposedObjectIds,
          actorUid,
          at: new Date(),
        },
      } as never,
    }
  );

  await initializeBookingSettings(db);
  const complete = mappingApprovalIsComplete(report);
  if (data.approvalStatus === "approved" && complete) {
    await db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" } as Record<string, unknown>,
      {
        $set: {
          physicalMappingApproved: true,
          physicalMappingApprovedAt: approvedAt ?? new Date(),
          physicalMappingApprovedBy: actorUid ?? null,
          updatedAt: new Date(),
        },
      }
    );
  } else {
    await db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
      { _id: "default" } as Record<string, unknown>,
      {
        $set: {
          physicalMappingApproved: false,
          physicalMappingApprovedAt: null,
          physicalMappingApprovedBy: null,
          updatedAt: new Date(),
        },
      }
    );
  }

  const rows = await getInventoryMappingReport(db);
  const updated = rows.find((r) => r.roomTypeId === data.roomTypeId);
  if (!updated) throw new DomainError("NOT_FOUND", "Mapping row not found after update.");
  return updated;
}

export async function invalidateMappingApproval(
  db: Db,
  roomTypeId: string,
  reason: string
): Promise<void> {
  if (!ObjectId.isValid(roomTypeId)) return;
  const _id = new ObjectId(roomTypeId);
  const room = await db.collection(roomsCollectionName()).findOne({ _id });
  const mapping = room?.inventoryMapping as { approvalStatus?: string; mappingVersion?: number } | undefined;
  if (!mapping || mapping.approvalStatus !== "approved") return;

  await db.collection(roomsCollectionName()).updateOne(
    { _id },
    {
      $set: {
        "inventoryMapping.approvalStatus": "needs_review",
        "inventoryMapping.invalidatedAt": new Date(),
        "inventoryMapping.invalidationReason": reason,
        updatedAt: new Date(),
      },
      $push: {
        inventoryMappingHistory: {
          mappingVersion: mapping.mappingVersion ?? 0,
          approvalStatus: "needs_review",
          reason,
          at: new Date(),
        },
      } as never,
    }
  );

  await db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
    { _id: "default" } as Record<string, unknown>,
    {
      $set: {
        physicalMappingApproved: false,
        physicalMappingApprovedAt: null,
        physicalMappingApprovedBy: null,
        updatedAt: new Date(),
      },
    }
  );
}