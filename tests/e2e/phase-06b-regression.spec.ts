import { test, expect } from "./fixtures/admin";

test.describe("Phase 06B P0 regressions", () => {
  test("inventory mapping renders without runtime errors", async ({ page, openAdmin }) => {
    await openAdmin("/admin/rooms/mapping");
    await expect(page.getByRole("heading", { name: /inventory mapping/i })).toBeVisible();
    await expect(page.getByText(/needs review|unmapped|approved/i).filter({ visible: true }).first()).toBeVisible();
  });

  test("physical room detail and edit load fixture unit", async ({ page, openAdmin }) => {
    await openAdmin("/admin/rooms/units/fixture-unit-101");
    await expect(page.getByRole("heading", { name: /room A01/i })).toBeVisible();
    await openAdmin("/admin/rooms/units/fixture-unit-101/edit");
    await expect(page.getByLabel(/room number/i)).toHaveValue("A01");
  });

  test("amenities management loads catalog", async ({ page, openAdmin }) => {
    await openAdmin("/admin/rooms/amenities");
    await expect(page.getByText("Free Wi-Fi")).toBeVisible();
    await page.getByPlaceholder("Search amenities").fill("wifi");
    await expect(page.getByText("Free Wi-Fi")).toBeVisible();
  });

  test("bulk preview disables confirm when conflicts exist", async ({ page, openAdmin }) => {
    await openAdmin("/admin/rooms/units/bulk");
    await page.locator("select").first().selectOption({ index: 1 });
    await page.getByRole("button", { name: /preview generated rooms/i }).click();
    await expect(page.getByText(/existing:\s*A01/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /confirm and create rooms/i })).toBeDisabled();
  });

  test("inventory readiness dashboard shows summary", async ({ page, openAdmin }) => {
    await openAdmin("/admin/rooms/readiness");
    await expect(page.getByText(/checks ready/i)).toBeVisible();
    await expect(page.getByText(/refresh readiness/i)).toBeVisible();
  });
});