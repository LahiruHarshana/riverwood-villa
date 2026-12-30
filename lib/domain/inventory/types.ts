import type { ObjectId } from "mongodb";

export type UnitOperationalStatus = "in_service" | "out_of_service" | "archived";

export type InventoryAllocationType =
  | "reservation"
  | "pending_hold"
  | "maintenance"
  | "owner_block"
  | "ota_block";

export type IcalSyncStatus = "ok" | "error" | "skipped";

export type RoomUnitDocument = {
  _id: ObjectId;
  roomTypeId: ObjectId;
  roomNumber: string;
  normalizedRoomNumber: string;
  internalName?: string;
  floor?: string;
  building?: string;
  operationalStatus: UnitOperationalStatus;
  notes?: string;
  icalImportUrl?: string;
  icalExportToken?: string;
  icalSyncEnabled?: boolean;
  icalLastSyncedAt?: Date;
  icalLastSyncStatus?: IcalSyncStatus;
  icalLastSyncError?: string;
  createdAt: Date;
  updatedAt: Date;
  archivedAt?: Date;
  createdBy?: string;
  updatedBy?: string;
  version: number;
};

export type VillaConfigurationDocument = {
  _id: ObjectId;
  name: string;
  slug?: string;
  publicDisplayName?: string;
  description?: string;
  enabled: boolean;
  includedUnitIds: ObjectId[];
  excludedUnitIds: ObjectId[];
  maxGuests?: number;
  maxAdults?: number;
  maxChildren?: number;
  maxInfants?: number;
  configurationVersion: number;
  mappingApproved: boolean;
  /** Optional villa nightly base in minor units. Never inferred from room sums. */
  basePriceMinor?: number | null;
  currency?: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: string;
  updatedBy?: string;
};

export type InventoryNightDocument = {
  _id: ObjectId;
  unitId: ObjectId;
  roomTypeId: ObjectId;
  dateKey: string;
  allocationType: InventoryAllocationType;
  reservationId?: ObjectId;
  reservationItemId?: ObjectId;
  blockId?: ObjectId;
  status?: string;
  active: boolean;
  source?: string;
  externalUid?: string;
  holdExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  releasedAt?: Date;
  releaseReason?: string;
  createdBy?: string;
  schemaVersion: number;
};

export type UnitNightKey = {
  unitId: string;
  dateKey: string;
};

export function unitNightIdentity(unitId: string, dateKey: string): string {
  return `${unitId}::${dateKey}`;
}

export function parseUnitNightIdentity(value: string): UnitNightKey {
  const [unitId, dateKey] = value.split("::");
  return { unitId, dateKey };
}
