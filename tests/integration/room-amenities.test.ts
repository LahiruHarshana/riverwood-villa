import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestMongo, type TestMongo } from "@/tests/helpers/mongo-test";
import { archiveRoomAmenity, createRoomAmenity, listRoomAmenities, restoreRoomAmenity } from "@/lib/services/room-amenities";
import { DomainError } from "@/lib/domain/errors";

describe("room amenities catalog", () => {
  let ctx: TestMongo;

  beforeAll(async () => {
    ctx = await createTestMongo("amenities");
  }, 120000);

  afterAll(async () => {
    await ctx.stop();
  });

  it("creates and lists amenities", async () => {
    const created = await createRoomAmenity(ctx.db, {
      key: "river_view_desk",
      displayName: "River view desk",
      category: "Bedroom",
    });
    const rows = await listRoomAmenities(ctx.db, { search: "river" });
    expect(rows.some((r) => r._id.equals(created._id))).toBe(true);
  });

  it("finds Free Wi-Fi style amenities via wifi alias search", async () => {
    await createRoomAmenity(ctx.db, {
      key: "free_wifi",
      displayName: "Free Wi-Fi",
      category: "Internet",
    });
    const rows = await listRoomAmenities(ctx.db, { search: "wifi" });
    expect(rows.some((r) => r.displayName === "Free Wi-Fi")).toBe(true);
  });

  it("prevents duplicate keys", async () => {
    await createRoomAmenity(ctx.db, {
      key: "dup_key",
      displayName: "Dup A",
      category: "General",
    });
    await expect(
      createRoomAmenity(ctx.db, {
        key: "dup_key",
        displayName: "Dup B",
        category: "General",
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("archives and restores amenities", async () => {
    const row = await createRoomAmenity(ctx.db, {
      key: "archive_me",
      displayName: "Archive me",
      category: "Other",
    });
    const archived = await archiveRoomAmenity(ctx.db, row._id.toString());
    expect(archived.active).toBe(false);
    const restored = await restoreRoomAmenity(ctx.db, row._id.toString());
    expect(restored.active).toBe(true);
  });
});