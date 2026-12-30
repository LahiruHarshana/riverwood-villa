import { describe, expect, it } from "vitest";
import { loadRoomsForSitemap, roomSitemapEntries } from "@/lib/sitemap-rooms";

describe("sitemap room lookup", () => {
  it("includes published room URLs when rooms are available", async () => {
    const rooms = await loadRoomsForSitemap(async () => [{ slug: "deluxe-double-room" }]);
    const entries = roomSitemapEntries(rooms, "https://riverwoodvillaweligama.com");
    expect(entries).toHaveLength(1);
    expect(entries[0]?.url).toBe("https://riverwoodvillaweligama.com/rooms/deluxe-double-room");
  });

  it("returns no room URLs when the published room list is empty", async () => {
    const rooms = await loadRoomsForSitemap(async () => []);
    expect(roomSitemapEntries(rooms, "https://riverwoodvillaweligama.com")).toEqual([]);
  });

  it("throws when room lookup times out instead of dropping URLs", async () => {
    await expect(
      loadRoomsForSitemap(
        () =>
          new Promise(() => {
            /* never resolves */
          }),
        20
      )
    ).rejects.toThrow("Sitemap room lookup timed out.");
  });

  it("throws when the database is unavailable", async () => {
    await expect(
      loadRoomsForSitemap(async () => {
        throw new Error("server selection timed out");
      })
    ).rejects.toThrow("server selection timed out");
  });
});
