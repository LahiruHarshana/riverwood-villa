export const SITEMAP_ROOM_LOOKUP_TIMEOUT_MS = 15000;

export type SitemapRoom = {
  slug: string;
};

export type SitemapEntry = {
  url: string;
  lastModified: Date;
  changeFrequency: "weekly";
  priority: number;
};

export function roomSitemapEntries(rooms: SitemapRoom[], siteUrl: string): SitemapEntry[] {
  return rooms.map((room) => ({
    url: `${siteUrl}/rooms/${room.slug}`,
    lastModified: new Date("2026-08-17"),
    changeFrequency: "weekly",
    priority: 0.88,
  }));
}

export async function loadRoomsForSitemap<T extends SitemapRoom>(
  loadRooms: () => Promise<T[]>,
  timeoutMs = SITEMAP_ROOM_LOOKUP_TIMEOUT_MS
): Promise<T[]> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      loadRooms(),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error("Sitemap room lookup timed out.")), timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
