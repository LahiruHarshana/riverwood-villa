import { test, expect } from "@playwright/test";

test.describe("Public website smoke tests", () => {
  test("homepage and primary routes render without admin chrome", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".admin-ops-app")).toHaveCount(0);
    await expect(page.locator(".site-nav, .mp-header").first()).toBeVisible();

    await page.goto("/rooms");
    await expect(page.locator(".admin-ops-app")).toHaveCount(0);

    await page.goto("/gallery");
    await expect(page.locator(".admin-ops-app")).toHaveCount(0);

    await page.goto("/contact");
    await expect(page.locator(".admin-ops-app")).toHaveCount(0);
  });

  test("homepage has no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBeFalsy();
  });
});