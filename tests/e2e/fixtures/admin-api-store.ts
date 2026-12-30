/** Stateful browser fixture data shared with Playwright admin API mocks. */

export type FixtureRoomUnit = {
  id: string;
  roomTypeId: string;
  roomNumber: string;
  normalizedRoomNumber: string;
  internalName?: string;
  floor?: string;
  operationalStatus: "in_service" | "out_of_service" | "archived";
  notes?: string;
  version: number;
};

export type FixtureAmenity = {
  id: string;
  key: string;
  displayName: string;
  category: string;
  active: boolean;
  usageCount: number;
  displayOrder: number;
};

export type FixtureMappingRow = {
  roomTypeId: string;
  roomName: string;
  slug: string;
  bookingCount: number;
  activeLegacyBlocks: number;
  configuredUnits: number;
  proposedUnitIds: string[];
  approvalStatus: string;
  conflictCount: number;
  mappingVersion: number;
};

export function createDefaultUnits(): FixtureRoomUnit[] {
  return [
    {
      id: "fixture-unit-101",
      roomTypeId: "fixture-room-deluxe",
      roomNumber: "A01",
      normalizedRoomNumber: "A01",
      internalName: "River wing 101",
      floor: "1",
      operationalStatus: "in_service",
      version: 2,
    },
    {
      id: "fixture-unit-102",
      roomTypeId: "fixture-room-deluxe",
      roomNumber: "A02",
      normalizedRoomNumber: "A02",
      internalName: "River wing 102",
      floor: "1",
      operationalStatus: "out_of_service",
      version: 1,
    },
    {
      id: "fixture-unit-103",
      roomTypeId: "fixture-room-deluxe",
      roomNumber: "A03",
      normalizedRoomNumber: "A03",
      internalName: "River wing 103",
      floor: "2",
      operationalStatus: "in_service",
      version: 1,
    },
  ];
}

export function createMappingRows(): FixtureMappingRow[] {
  return [
    {
      roomTypeId: "fixture-room-deluxe",
      roomName: "Deluxe Double Room",
      slug: "deluxe-double",
      bookingCount: 3,
      activeLegacyBlocks: 2,
      configuredUnits: 3,
      proposedUnitIds: ["fixture-unit-101"],
      approvalStatus: "needs_review",
      conflictCount: 0,
      mappingVersion: 1,
    },
    {
      roomTypeId: "fixture-room-family",
      roomName: "Family Room",
      slug: "family-room",
      bookingCount: 1,
      activeLegacyBlocks: 0,
      configuredUnits: 0,
      proposedUnitIds: ["fixture-unit-101"],
      approvalStatus: "draft",
      conflictCount: 1,
      mappingVersion: 0,
    },
    {
      roomTypeId: "fixture-room-superior",
      roomName: "Superior Double Room",
      slug: "superior-double",
      bookingCount: 0,
      activeLegacyBlocks: 0,
      configuredUnits: 0,
      proposedUnitIds: [],
      approvalStatus: "unmapped",
      conflictCount: 0,
      mappingVersion: 0,
    },
  ];
}

export function createReadinessIndicators() {
  return [
    { id: "physical_rooms", label: "Physical room configuration", state: "ready", detail: "3 configured · 2 in service · 1 out of service", href: "/admin/rooms/units" },
    { id: "duplicate_numbers", label: "Unique room numbers", state: "ready", detail: "No duplicates detected", href: "/admin/rooms/units" },
    { id: "room_type_relationships", label: "Valid room type relationships", state: "ready", detail: "Every physical room belongs to an existing room type", href: "/admin/rooms/units" },
    { id: "legacy_mapping", label: "Legacy inventory mapping", state: "needs_review", detail: "1 listings need review · 0 duplicate assignments", href: "/admin/rooms/mapping" },
    { id: "mapping_approval", label: "Owner mapping approval", state: "needs_review", detail: "Explicit approval required", href: "/admin/rooms/mapping" },
    { id: "inventory_indexes", label: "Required index readiness", state: "needs_setup", detail: "Missing: uniq_active_unitId_dateKey", href: "/admin/rooms/readiness" },
    { id: "legacy_blocks", label: "Legacy block reconciliation", state: "needs_review", detail: "Legacy roomBlocks remain the booking authority", href: "/admin/rooms/mapping" },
    { id: "orphan_bookings", label: "Orphan bookings", state: "ready", detail: "No orphan booking groups detected", href: "/admin/rooms/mapping" },
    { id: "conflicting_allocations", label: "Conflicting allocations", state: "unverified", detail: "No active inventory-night allocations were found", href: "/admin/rooms/readiness" },
    { id: "villa_configuration", label: "Entire villa configuration", state: "needs_review", detail: "2 units included · public activation disabled", href: "/admin/rooms/villa" },
    { id: "maintenance_policy", label: "Maintenance policy readiness", state: "unverified", detail: "Maintenance policy has not been explicitly acknowledged", href: "/admin/rooms/readiness" },
    { id: "production_activation", label: "Production activation approval", state: "disabled", detail: "No production activation control is exposed", href: "/admin/rooms/readiness" },
    { id: "inventory_v2_flag", label: "Inventory V2 state", state: "disabled", detail: "INVENTORY_V2 disabled — public traffic uses legacy blocks", href: "/admin/rooms/readiness" },
    { id: "production_cutover", label: "Production cutover state", state: "disabled", detail: "INVENTORY_V2_PRODUCTION_CUTOVER not approved", href: "/admin/rooms/readiness" },
  ];
}

export function createDefaultAmenities(): FixtureAmenity[] {
  return [
    {
      id: "amenity-wifi",
      key: "free_wifi",
      displayName: "Free Wi-Fi",
      category: "Internet",
      active: true,
      usageCount: 4,
      displayOrder: 1,
    },
    {
      id: "amenity-ac",
      key: "air_conditioning",
      displayName: "Air conditioning",
      category: "General",
      active: true,
      usageCount: 6,
      displayOrder: 2,
    },
  ];
}