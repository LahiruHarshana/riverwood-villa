export type UnitCountSummary = {
  configured: number;
  inService: number;
  outOfService: number;
  archived: number;
  totalIncludingArchived: number;
};

export function summarizePhysicalUnits(
  units: Array<{ operationalStatus?: string | null }>
): UnitCountSummary {
  let inService = 0;
  let outOfService = 0;
  let archived = 0;
  for (const unit of units) {
    if (unit.operationalStatus === "archived") archived += 1;
    else if (unit.operationalStatus === "out_of_service") outOfService += 1;
    else inService += 1;
  }
  return {
    configured: inService + outOfService,
    inService,
    outOfService,
    archived,
    totalIncludingArchived: units.length,
  };
}
