/**
 * Facade for reservation-linked inventory operations (V2).
 * Legacy booking routes remain unchanged until inventory mode cutover.
 */

export {
  allocateMultipleRooms,
  allocateEntireVilla,
  releaseReservationInventory,
  modifyReservationAllocation,
  confirmPendingHold,
  loadActiveAllocationForReservation,
  diffAllocations,
} from "@/lib/services/inventory-allocation";

export { runPendingHoldExpiration, resolveHoldExpiryForNewBooking, confirmHold } from "@/lib/services/pending-holds";
