import { AMENITY_CATALOG } from "@/lib/admin/amenities-catalog";

const catalogById = new Map(AMENITY_CATALOG.map((item) => [item.id, item]));
const catalogByLabel = new Map(
  AMENITY_CATALOG.map((item) => [item.label.toLowerCase().trim(), item])
);

export type ResolvedAmenity = {
  key: string;
  label: string;
  category: string;
  source: "catalog" | "legacy" | "custom";
};

export function normalizeLegacyAmenityLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ");
}

export function resolveRoomAmenities(input: {
  amenityIds?: string[];
  amenities?: string[];
  catalogLabels?: Map<string, string>;
}): ResolvedAmenity[] {
  const resolved: ResolvedAmenity[] = [];
  const seen = new Set<string>();

  for (const id of input.amenityIds ?? []) {
    const fromCatalog = catalogById.get(id);
    const label = input.catalogLabels?.get(id) ?? fromCatalog?.label ?? id;
    const key = `id:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    resolved.push({
      key: id,
      label,
      category: fromCatalog?.category ?? "Other",
      source: fromCatalog ? "catalog" : "custom",
    });
  }

  for (const raw of input.amenities ?? []) {
    const label = normalizeLegacyAmenityLabel(raw);
    if (!label) continue;
    const match = catalogByLabel.get(label.toLowerCase());
    const key = match ? `id:${match.id}` : `legacy:${label.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    resolved.push({
      key: match?.id ?? label,
      label: match?.label ?? label,
      category: match?.category ?? "Other",
      source: match ? "catalog" : "legacy",
    });
  }

  return resolved;
}

export function findDuplicateNormalizedLabels(labels: string[]): string[] {
  const counts = new Map<string, number>();
  for (const raw of labels) {
    const norm = normalizeLegacyAmenityLabel(raw).toLowerCase();
    counts.set(norm, (counts.get(norm) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, c]) => c > 1).map(([k]) => k);
}