import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";
import { bedTypeSchema } from "@/lib/validation/room-wizard";
import { z } from "zod";

export type BedType = z.infer<typeof bedTypeSchema>;

export const BED_TYPE_LABELS: Record<BedType, string> = {
  single: "Single Bed",
  double: "Double Bed",
  large_double: "Large Double Bed",
  queen: "Queen Bed",
  king: "King Bed",
  extra_large_double: "Extra Large Double Bed",
  twin: "Twin Beds",
  bunk: "Bunk Bed",
  sofa: "Sofa Bed",
  futon: "Futon",
  other: "Other",
};

/** Physical beds in a bedroom row (twin pairs count as one sleeping unit). */
export function countPhysicalBedsInRow(beds: { type: BedType; quantity: number }[]): number {
  return beds.reduce((sum, bed) => {
    if (bed.type === "twin") return sum + bed.quantity;
    return sum + bed.quantity;
  }, 0);
}

export function formatBedSummary(bed: { type: BedType; quantity: number }): string {
  const label = BED_TYPE_LABELS[bed.type] ?? bed.type;
  return bed.quantity > 1 ? `${bed.quantity} ${label}` : `1 ${label}`;
}

export function buildSleepingArrangementSummary(values: RoomWizardFormValues): string[] {
  const lines: string[] = [];
  const bedrooms = values.bedConfiguration?.bedrooms ?? [];
  bedrooms.forEach((room, index) => {
    const title = room.name?.trim() || `Bedroom ${index + 1}`;
    const beds = room.beds.map(formatBedSummary).join(", ");
    lines.push(beds ? `${title}\n${beds}` : `${title}\n(No beds listed)`);
  });
  const alt = values.bedConfiguration?.alternativeConfigurations ?? [];
  if (alt.length > 0) {
    lines.push("Alternative arrangements");
    alt.forEach((room, index) => {
      const beds = room.beds.map(formatBedSummary).join(", ");
      lines.push(`Option ${index + 1}: ${beds || "—"}`);
    });
  }
  return lines;
}

export function validateCapacityConsistency(values: RoomWizardFormValues): string[] {
  const warnings: string[] = [];
  const bedroomRows = values.bedConfiguration?.bedrooms ?? [];
  if (bedroomRows.length > 0 && (values.bedrooms ?? 0) !== bedroomRows.length) {
    warnings.push("Bedroom count does not match configured bedrooms.");
  }
  const totalBeds = bedroomRows.reduce((sum, row) => sum + countPhysicalBedsInRow(row.beds), 0);
  if (totalBeds > 0 && values.maxGuests > 0 && values.maxGuests < totalBeds) {
    warnings.push("Maximum guests is lower than the number of physical beds.");
  }
  return warnings;
}