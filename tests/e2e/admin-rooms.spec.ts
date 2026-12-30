import { test, expect } from "./fixtures/admin";
import { listedItem, visibleListedItem } from "./fixtures/viewport";

test.describe("Admin room types (API fixtures)", () => {
  test("search and filters update results", async ({ page, openAdmin }) => {
    await openAdmin("/admin/rooms");
    await expect(visibleListedItem(page, "Deluxe Double Room")).toBeVisible();

    await page.getByPlaceholder(/search room name/i).fill("family");
    await expect(visibleListedItem(page, "Family Room")).toBeVisible();
    await expect(listedItem(page, "Deluxe Double Room")).toHaveCount(0);

    await page.getByPlaceholder(/search room name/i).fill("");
    await page.getByRole("button", { name: "Unavailable" }).click();
    await expect(visibleListedItem(page, "Inactive Maintenance Room")).toBeVisible();
  });

  test("room wizard create and edit render", async ({ page, openAdmin }) => {
    await openAdmin("/admin/rooms/new");
    await expect(page.getByRole("heading", { name: /add room type/i })).toBeVisible();
    await expect(page.getByText(/room details/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /save draft/i })).toBeVisible();

    await openAdmin("/admin/rooms/fixture-room-deluxe/edit");
    await expect(page.getByRole("heading", { name: /edit room type/i })).toBeVisible();
    await expect(page.locator('input[name="name"]')).toHaveValue("Deluxe Double Room");
    await expect(page.getByText("Beds & Occupancy")).toBeVisible();
  });
});