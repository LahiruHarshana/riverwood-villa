import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { evaluateInventoryV2Readiness, isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { verifyInventoryV2Indexes } from "@/lib/db/inventory-indexes";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { validateInventoryMapping } from "@/lib/services/inventory-mapping";
import { getVillaConfiguration } from "@/lib/services/villa-inventory";
import { listRoomUnits } from "@/lib/services/room-units";
import { normalizeRoomNumber } from "@/lib/validation/inventory";
import { summarizePhysicalUnits } from "@/lib/inventory/unit-counts";

export type ReadinessIndicatorState =
  | "ready"
  | "needs_setup"
  | "needs_review"
  | "conflict"
  | "disabled"
  | "unverified"
  | "not_applicable";

export type ReadinessIndicator = {
  id: string;
  label: string;
  state: ReadinessIndicatorState;
  detail: string;
};

export async function buildInventoryReadinessSummary(db: Db): Promise<{
  indicators: (ReadinessIndicator & { href?: string })[];
  productionActivationReady: boolean;
  summary: {
    readyCount: number;
    totalChecks: number;
    outstanding: number;
    criticalBlockers: number;
    verifiedAt: string;
  };
}> {
  const units = await listRoomUnits(db);
  const counts = summarizePhysicalUnits(units);
  const villa = await getVillaConfiguration(db);
  const mapping = await validateInventoryMapping(db);
  const settings = await getBookingSettings(db);
  const indexResult = await verifyInventoryV2Indexes(db);
  const rooms = await db.collection(roomsCollectionName()).find({}).project({ _id: 1, name: 1 }).toArray();
  const roomIds = new Set(rooms.map((room) => room._id.toString()));

  const normSeen = new Set<string>();
  let duplicateNumbers = 0;
  for (const unit of units) {
    const norm = normalizeRoomNumber(unit.roomNumber);
    if (normSeen.has(norm)) duplicateNumbers++;
    normSeen.add(norm);
  }

  const invalidRelationships = units.filter((unit) => !roomIds.has(unit.roomTypeId.toString())).length;
  const approvedRows = mapping.rows.filter((row) => row.approvalStatus === "approved").length;
  const ownerApproved = Boolean(settings.physicalMappingApproved) && approvedRows > 0;

  const today = new Date().toISOString().slice(0, 10);
  const futureNights = await db.collection(COLLECTION_NAMES.inventoryNights).countDocuments({
    active: true,
    dateKey: { $gte: today },
  });
  const overlapping = await db
    .collection(COLLECTION_NAMES.inventoryNights)
    .aggregate<{ _id: { unitId: ObjectId; dateKey: string }; count: number }>([
      { $match: { active: true, dateKey: { $gte: today } } },
      { $group: { _id: { unitId: "$unitId", dateKey: "$dateKey" }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();

  const maintenancePolicy = await db.collection(COLLECTION_NAMES.bookingSettings).findOne({ _id: "default" } as never);
  const maintenanceDocumented = Boolean(
    (maintenancePolicy as { maintenancePolicyAcknowledged?: boolean } | null)?.maintenancePolicyAcknowledged
  );

  const villaWarnings: string[] = [];
  if (!villa) villaWarnings.push("No villa configuration saved");
  if (villa?.includedUnitIds?.length) {
    const unitIds = new Set(units.map((unit) => unit._id.toString()));
    const missing = villa.includedUnitIds.filter((id) => !unitIds.has(id.toString()));
    if (missing.length) villaWarnings.push(`${missing.length} invalid unit references`);
    const archivedSelected = units.filter(
      (unit) => villa.includedUnitIds.some((id) => id.equals(unit._id)) && unit.operationalStatus === "archived"
    );
    if (archivedSelected.length) villaWarnings.push(`${archivedSelected.length} archived rooms selected`);
    const outSelected = units.filter(
      (unit) => villa.includedUnitIds.some((id) => id.equals(unit._id)) && unit.operationalStatus === "out_of_service"
    );
    if (outSelected.length) villaWarnings.push(`${outSelected.length} out-of-service rooms selected`);
  }

  const migrationReconciled = Boolean(settings.inventoryMigrationReconciled);

  const v2Eval = evaluateInventoryV2Readiness({
    indexesVerified: indexResult.ok,
    settingsPresent: Boolean(settings),
    physicalMappingApproved: settings.physicalMappingApproved,
    migrationReconciled,
    transactionsSupported: true,
  });

  const cutoverApproved = process.env.INVENTORY_V2_PRODUCTION_CUTOVER === "approved";

  const indicators: (ReadinessIndicator & { href?: string })[] = [
    {
      id: "physical_rooms",
      label: "Physical room configuration",
      state: counts.configured > 0 ? "ready" : "needs_setup",
      detail: `${counts.configured} configured non-archived · ${counts.inService} in service · ${counts.outOfService} out of service · ${counts.archived} archived`,
      href: "/admin/rooms/units",
    },
    {
      id: "duplicate_numbers",
      label: "Unique room numbers",
      state: duplicateNumbers > 0 ? "conflict" : units.length ? "ready" : "unverified",
      detail: duplicateNumbers > 0 ? `${duplicateNumbers} normalized duplicates` : units.length ? "No duplicates detected" : "No physical rooms to verify",
      href: "/admin/rooms/units",
    },
    {
      id: "room_type_relationships",
      label: "Valid room type relationships",
      state: invalidRelationships > 0 ? "conflict" : units.length ? "ready" : "unverified",
      detail:
        invalidRelationships > 0
          ? `${invalidRelationships} units reference a missing room type`
          : units.length
            ? "Every physical room belongs to an existing room type"
            : "No physical rooms to relate",
      href: "/admin/rooms/units",
    },
    {
      id: "legacy_mapping",
      label: "Legacy inventory mapping",
      state:
        mapping.duplicateAssignments > 0
          ? "conflict"
          : mapping.unmappedListings > 0
            ? "needs_review"
            : mapping.rows.length
              ? "needs_review"
              : "needs_setup",
      detail: `${mapping.unmappedListings} listings need review · ${mapping.duplicateAssignments} duplicate assignments`,
      href: "/admin/rooms/mapping",
    },
    {
      id: "mapping_approval",
      label: "Owner mapping approval",
      state: ownerApproved ? "ready" : approvedRows > 0 ? "needs_review" : "needs_review",
      detail: ownerApproved
        ? `${approvedRows} listing mappings approved and booking settings flag set`
        : "Explicit owner approval is still required. Missing approval is not treated as ready.",
      href: "/admin/rooms/mapping",
    },
    {
      id: "inventory_indexes",
      label: "Required index readiness",
      state: indexResult.ok ? "ready" : "needs_setup",
      detail: indexResult.ok ? "V2 indexes verified on this database" : `Missing: ${indexResult.missing.join(", ") || "index verification incomplete"}`,
      href: "/admin/rooms/readiness",
    },
    {
      id: "legacy_blocks",
      label: "Legacy block reconciliation",
      state:
        migrationReconciled && mapping.unmappedListings === 0 && mapping.orphanBookings === 0 && overlapping.length === 0
          ? "ready"
          : mapping.rows.some((row) => row.activeLegacyBlocks > 0 && row.approvalStatus !== "approved")
            ? "needs_review"
            : mapping.rows.length
              ? "needs_review"
              : "unverified",
      detail:
        migrationReconciled && mapping.unmappedListings === 0 && mapping.orphanBookings === 0 && overlapping.length === 0
          ? "Legacy roomBlocks are reconciled with inventoryNights."
          : "Legacy roomBlocks remain the booking authority. Reconciliation is not complete until mappings are approved and migration is reconciled.",
      href: "/admin/rooms/mapping",
    },
    {
      id: "orphan_bookings",
      label: "Orphan bookings",
      state: mapping.orphanBookings > 0 ? "conflict" : mapping.rows.length ? "ready" : "unverified",
      detail:
        mapping.orphanBookings > 0
          ? `${mapping.orphanBookings} booking groups have no proposed physical units`
          : "No orphan booking groups detected in the mapping report",
      href: "/admin/rooms/mapping",
    },
    {
      id: "conflicting_allocations",
      label: "Conflicting allocations",
      state: overlapping.length > 0 ? "conflict" : futureNights > 0 ? "needs_review" : "unverified",
      detail:
        overlapping.length > 0
          ? `${overlapping.length} unit-nights have more than one active allocation`
          : futureNights > 0
            ? `${futureNights} future inventory nights exist and still need review`
            : "No active inventory-night allocations were found. This is unverified, not ready.",
      href: "/admin/rooms/readiness",
    },
    {
      id: "villa_configuration",
      label: "Entire villa configuration",
      state: !villa
        ? "needs_setup"
        : villaWarnings.length
          ? "needs_review"
          : villa.includedUnitIds.length
            ? "needs_review"
            : "needs_setup",
      detail: villa
        ? `${villa.includedUnitIds.length} units included · public activation disabled · ${villaWarnings.join("; ") || "configuration saved"}`
        : "No villa configuration saved",
      href: "/admin/rooms/villa",
    },
    {
      id: "maintenance_policy",
      label: "Maintenance policy readiness",
      state: maintenanceDocumented ? "ready" : "unverified",
      detail: maintenanceDocumented
        ? "Maintenance policy acknowledgement is recorded"
        : "Maintenance policy has not been explicitly acknowledged. Unverified is not ready.",
      href: "/admin/rooms/readiness",
    },
    {
      id: "production_activation",
      label: "Production activation approval",
      state: "disabled",
      detail: "No production activation control is exposed. Owner approval is still required.",
      href: "/admin/rooms/readiness",
    },
    {
      id: "inventory_v2_flag",
      label: "Inventory V2 state",
      state: isInventoryV2Enabled() ? "needs_review" : "disabled",
      detail: isInventoryV2Enabled()
        ? "INVENTORY_V2 is enabled in this process. Production cutover is still separate."
        : "INVENTORY_V2 disabled — public traffic uses legacy blocks",
      href: "/admin/rooms/readiness",
    },
    {
      id: "production_cutover",
      label: "Production cutover state",
      state: cutoverApproved ? "needs_review" : "disabled",
      detail: cutoverApproved
        ? "Cutover flag is set in this environment and still requires the remaining gates."
        : v2Eval.blockers.join(" · ") || "INVENTORY_V2_PRODUCTION_CUTOVER is not approved",
      href: "/admin/rooms/readiness",
    },
  ];

  const productionActivationReady =
    v2Eval.ready &&
    counts.configured > 0 &&
    duplicateNumbers === 0 &&
    invalidRelationships === 0 &&
    mapping.duplicateAssignments === 0 &&
    mapping.unmappedListings === 0 &&
    mapping.orphanBookings === 0 &&
    overlapping.length === 0 &&
    ownerApproved;

  const productionActivationIndicator = indicators.find((item) => item.id === "production_activation");
  if (productionActivationIndicator) {
    productionActivationIndicator.state = productionActivationReady ? "ready" : "disabled";
    productionActivationIndicator.detail = productionActivationReady
      ? "All inventory V2 readiness checks and cutover gates are satisfied."
      : v2Eval.blockers.join(" · ") || "Owner approval and migration reconciliation are still required.";
  }

  const readyCount = indicators.filter((item) => item.state === "ready").length;
  const criticalBlockers = indicators.filter((item) => item.state === "conflict").length;

  return {
    indicators,
    productionActivationReady,
    summary: {
      readyCount,
      totalChecks: indicators.length,
      outstanding: indicators.filter((item) => item.state !== "ready" && item.state !== "disabled" && item.state !== "not_applicable").length,
      criticalBlockers,
      verifiedAt: new Date().toISOString(),
    },
  };
}
