import { test, expect } from "./fixtures/admin";

test.describe("Admin responsive shell (API fixtures)", () => {
  test("mobile drawer opens and closes", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await openAdmin("/admin");
    await page.getByRole("button", { name: /open navigation menu/i }).click();
    await expect(page.locator(".admin-ops-sidebar.is-mobile-open")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".admin-ops-sidebar.is-mobile-open")).toHaveCount(0);
  });

  test("collapsed desktop sidebar toggles", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin");
    await page.getByRole("button", { name: /collapse sidebar/i }).click();
    await expect(page.locator(".admin-ops-app[data-sidebar-collapsed='true']")).toBeVisible();
  });
});