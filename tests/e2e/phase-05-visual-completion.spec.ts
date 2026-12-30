import path from "node:path";
import { test, expect } from "./fixtures/admin";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-05/screenshots");

async function stableShot(page: import("@playwright/test").Page, fileName: string) {
  await page.evaluate(() => document.documentElement.setAttribute("data-disable-admin-animations", "true"));
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(screenshotDir, fileName), fullPage: true, animations: "disabled" });
}

test.describe("Phase 05 visual completion", () => {
  test.beforeEach(({ }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Capture uses desktop-chrome");
  });

  test("remaining physical room and villa states", async ({ page, openAdmin }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });

    await openAdmin("/admin/rooms/units/new");
    await page.locator("select").first().selectOption({ index: 1 });
    await page.getByText("Room number").locator("..").locator("input").fill("A01");
    await page.getByRole("button", { name: /save room/i }).click();
    await expect(page.getByText(/already exists/i)).toBeVisible();
    await stableShot(page, "08-duplicate-room-validation.png");

    await openAdmin("/admin/rooms/units/fixture-unit-102/edit");
    await page.getByText("Operational status").locator("..").locator("select").selectOption("out_of_service");
    await stableShot(page, "10-room-status-change.png");

    await openAdmin("/admin/rooms/units/fixture-unit-102");
    await page.getByRole("button", { name: /archive room/i }).click();
    await expect(page.getByText(/room archived/i)).toBeVisible();
    await stableShot(page, "11-archive-confirmation.png");

    await openAdmin("/admin/rooms/units/fixture-unit-103");
    await page.getByRole("button", { name: /archive room/i }).click();
    await expect(page.getByText(/active reservation blocks archive/i)).toBeVisible();
    await stableShot(page, "12-archive-conflict.png");

    await openAdmin("/admin/rooms/villa");
    await expect(page.getByText(/not in service/i)).toBeVisible();
    await stableShot(page, "15-entire-villa-validation.png");

    await page.setViewportSize({ width: 393, height: 852 });
    await openAdmin("/admin/rooms/villa");
    await expect(page.getByText(/entire villa/i).first()).toBeVisible();
    await stableShot(page, "16-entire-villa-mobile.png");
  });
});