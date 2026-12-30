const ALIASES: Record<string, string[]> = {
  wifi: ["free_wifi", "free wi-fi", "wi-fi", "wireless"],
  "wi fi": ["free_wifi", "free wi-fi"],
  "wi-fi": ["free_wifi", "free wi-fi"],
  aircon: ["air_conditioning", "air conditioning"],
  ac: ["air_conditioning", "air conditioning"],
  tv: ["television", "flat_screen_tv", "flat-screen tv"],
};

function normalizeSearchTerm(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[_\s]+/g, " ")
    .replace(/-/g, " ");
}

export function amenityMatchesSearch(
  query: string,
  fields: { id: string; label: string; category?: string; key?: string }
): boolean {
  const normalized = normalizeSearchTerm(query);
  if (!normalized) return true;

  const labelNorm = normalizeSearchTerm(fields.label);
  const categoryNorm = normalizeSearchTerm(fields.category ?? "");
  const idNorm = normalizeSearchTerm(fields.id.replace(/_/g, " "));
  const keyNorm = normalizeSearchTerm((fields.key ?? fields.id).replace(/_/g, " "));

  if (labelNorm.includes(normalized) || idNorm.includes(normalized) || keyNorm.includes(normalized)) {
    return true;
  }
  if (categoryNorm.includes(normalized)) return true;

  const aliasKey = normalized.replace(/\s+/g, " ");
  const aliases = ALIASES[aliasKey] ?? ALIASES[normalized.replace(/\s/g, "")];
  if (aliases) {
    return aliases.some((alias) => {
      const a = normalizeSearchTerm(alias);
      return labelNorm.includes(a) || idNorm.includes(a.replace(/\s/g, "_"));
    });
  }

  if (normalized.length >= 3) {
    return (
      labelNorm.includes(normalized) ||
      idNorm.includes(normalized.replace(/\s/g, "_"))
    );
  }

  return false;
}