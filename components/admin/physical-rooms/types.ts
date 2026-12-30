export type SerializedRoomUnit = {
  id: string;
  roomTypeId: string;
  roomNumber: string;
  normalizedRoomNumber: string;
  internalName?: string;
  floor?: string;
  building?: string;
  operationalStatus: "in_service" | "out_of_service" | "archived";
  notes?: string;
  villaInclusion?: "included" | "excluded" | "unknown";
  upcomingAllocation?: "none" | "allocated" | "unknown";
  createdAt: string;
  updatedAt: string;
  version: number;
};

export type RoomUnitListResponse = {
  units: SerializedRoomUnit[];
  counts: {
    total: number;
    configured: number;
    in_service: number;
    out_of_service: number;
    archived: number;
  };
  inventoryV2Enabled?: boolean;
};