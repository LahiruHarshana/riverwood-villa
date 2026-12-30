import type { RoomUnitDocument } from "@/lib/domain/inventory/types";

function isoDate(value: Date | string | undefined, fallback?: Date | string): string {
  const source = value || fallback;
  if (!source) return new Date(0).toISOString();
  const date = source instanceof Date ? source : new Date(source);
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

export function serializeRoomUnit(unit: RoomUnitDocument) {
  return {
    id: unit._id.toString(),
    roomTypeId: unit.roomTypeId.toString(),
    roomNumber: unit.roomNumber,
    normalizedRoomNumber: unit.normalizedRoomNumber,
    internalName: unit.internalName,
    floor: unit.floor,
    building: unit.building,
    operationalStatus: unit.operationalStatus,
    notes: unit.notes,
    createdAt: isoDate(unit.createdAt),
    updatedAt: isoDate(unit.updatedAt, unit.createdAt),
    version: unit.version ?? 0,
  };
}
