/**
 * Legacy roomBlocks helpers.
 * While INVENTORY_V2 is disabled, public booking continues to use roomBlocks
 * via existing app/api/bookings and app/api/availability routes.
 *
 * Do not dual-write multi-unit V2 allocations into roomBlocks (unique roomId+dateKey).
 */

import type { Db } from "mongodb";

export async function countActiveLegacyBlocks(db: Db): Promise<number> {
  return db.collection("roomBlocks").countDocuments({ active: { $ne: false } });
}

export async function listActiveLegacyBlocksForDates(db: Db, nightKeys: string[]) {
  return db
    .collection("roomBlocks")
    .find({ dateKey: { $in: nightKeys }, active: { $ne: false } })
    .toArray();
}
