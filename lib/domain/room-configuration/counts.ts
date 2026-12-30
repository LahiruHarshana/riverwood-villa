import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";

/** Bedroom count from structured configuration when present; otherwise legacy numeric field. */
export function resolveBedroomCount(values: Pick<RoomWizardFormValues, "bedrooms" | "bedConfiguration">): number {
  const structured = values.bedConfiguration?.bedrooms?.length ?? 0;
  if (structured > 0) return structured;
  return values.bedrooms ?? 0;
}

/** Bathroom count from structured configuration when present; otherwise legacy numeric field. */
export function resolveBathroomCount(
  values: Pick<RoomWizardFormValues, "bathrooms" | "bathroomConfigurations">
): number {
  const structured = values.bathroomConfigurations?.length ?? 0;
  if (structured > 0) return structured;
  return values.bathrooms ?? 0;
}

export function syncAggregateCounts(payload: RoomWizardFormValues): RoomWizardFormValues {
  return {
    ...payload,
    bedrooms: resolveBedroomCount(payload),
    bathrooms: resolveBathroomCount(payload),
  };
}