/**
 * Inventory mode configuration.
 * Default LEGACY keeps current public booking behavior on roomBlocks.
 * V2 must not activate without readiness checks (see isInventoryV2Ready).
 */

export type InventoryMode = "LEGACY" | "V2";

/**
 * IMPORTANT OPERATIONAL GUARD:
 * Once INVENTORY_V2=true accepts any booking write, `inventoryNights` is the sole
 * booking authority (V2 does NOT dual-write `roomBlocks`). Rolling `INVENTORY_V2`
 * back to false after V2 writes will NOT sync `inventoryNights` back to `roomBlocks`
 * and risks double-booking; use forward recovery instead.
 */
export const INVENTORY_V2_NO_ROLLBACK_NOTICE =
  "Once INVENTORY_V2=true accepts writes, inventoryNights is the sole authority (no roomBlocks dual-write). Rolling back the flag does not sync inventoryNights back to roomBlocks.";

export function getInventoryMode(): InventoryMode {
  const raw = (process.env.INVENTORY_V2 || "false").toLowerCase().trim();
  if (raw === "true" || raw === "1" || raw === "yes") {
    return "V2";
  }
  return "LEGACY";
}

export function isInventoryV2Enabled(): boolean {
  return getInventoryMode() === "V2";
}

export type InventoryReadiness = {
  ready: boolean;
  blockers: string[];
};

/**
 * Feature flag alone is insufficient. Callers must pass verified readiness signals.
 * Production cutover remains blocked until Phase 16 / owner approval.
 */
export function evaluateInventoryV2Readiness(input: {
  indexesVerified: boolean;
  settingsPresent: boolean;
  physicalMappingApproved: boolean;
  migrationReconciled: boolean;
  transactionsSupported: boolean;
  forceAllow?: boolean;
}): InventoryReadiness {
  const blockers: string[] = [];

  if (!isInventoryV2Enabled() && !input.forceAllow) {
    blockers.push("INVENTORY_V2 env flag is not enabled.");
  }
  if (!input.indexesVerified) blockers.push("inventoryNights unique indexes not verified.");
  if (!input.settingsPresent) blockers.push("bookingSettings not initialized.");
  if (!input.physicalMappingApproved) blockers.push("Physical room mapping not approved.");
  if (!input.migrationReconciled) blockers.push("Inventory migration reconciliation incomplete.");
  if (!input.transactionsSupported) blockers.push("MongoDB transactions unavailable.");

  // Hard production blocker unless explicitly forced in controlled tests
  if (process.env.INVENTORY_V2_PRODUCTION_CUTOVER !== "approved") {
    blockers.push("INVENTORY_V2_PRODUCTION_CUTOVER is not approved (required for production).");
  }

  return { ready: blockers.length === 0, blockers };
}
