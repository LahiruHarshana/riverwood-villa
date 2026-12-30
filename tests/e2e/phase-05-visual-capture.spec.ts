import path from "node:path";
import { test, expect } from "./fixtures/admin";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-05/screenshots");

async function stableShot(page: import("@playwright/test").Page, fileName: string) {
  await page.evaluate(() => document.documentElement.setAttribute("data-disable-admin-animations", "true"));
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(screenshotDir, fileName), fullPage: true, animations: "disabled" });
}

test.describe("Phase 05 visual capture", () => {
  test.beforeEach(({ }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Capture uses desktop-chrome");
  });

  test("physical room management screens", async ({ page, openAdmin }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });

    await openAdmin("/admin/rooms");
    await stableShot(page, "01-room-types-updated.png");

    await openAdmin("/admin/rooms/units");
    await expect(page.getByRole("heading", { name: "Physical Rooms" })).toBeVisible();
    await stableShot(page, "02-physical-rooms-desktop.png");

    await page.setViewportSize({ width: 393, height: 852 });
    await openAdmin("/admin/rooms/units");
    await stableShot(page, "03-physical-rooms-mobile.png");

    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/units/new");
    await stableShot(page, "04-add-physical-room.png");

    await openAdmin("/admin/rooms/units/bulk");
    await stableShot(page, "06-bulk-create.png");

    await openAdmin("/admin/rooms/villa");
    await stableShot(page, "13-entire-villa-desktop.png");

    await openAdmin("/admin/rooms/mapping");
    await expect(page.getByText(/needs review|unmapped|approved/i).first()).toBeVisible();
    await stableShot(page, "17-inventory-mapping.png");

    await openAdmin("/admin/rooms/readiness");
    await stableShot(page, "19-inventory-readiness.png");

    await page.setViewportSize({ width: 768, height: 1024 });
    await openAdmin("/admin/rooms/units");
    await stableShot(page, "22-physical-rooms-tablet.png");

    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/units/fixture-unit-101");
    await stableShot(page, "09-physical-room-detail.png");

    await openAdmin("/admin/rooms/units/fixture-unit-101/edit");
    await stableShot(page, "05-edit-physical-room.png");

    await openAdmin("/admin/rooms/units/bulk");
    await page.locator("select").first().selectOption({ index: 1 });
    await page.getByRole("button", { name: /preview generated rooms/i }).click();
    await expect(page.getByText(/A01/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /confirm and create rooms/i })).toBeDisabled();
    await stableShot(page, "07-bulk-preview.png");

    await openAdmin("/admin/rooms/villa");
    await stableShot(page, "14-entire-villa-selection.png");

    await openAdmin("/admin/rooms/mapping?conflicts=1");
    await expect(page.getByText(/conflict/i).first()).toBeVisible();
    await stableShot(page, "18-mapping-conflicts.png");

    await openAdmin("/admin/rooms/fixture-room-deluxe/edit");
    await expect(page.getByRole("heading", { name: /Edit Room Type/i })).toBeVisible();
    await page.getByRole("button", { name: /physical rooms/i }).click();
    await stableShot(page, "20-wizard-physical-room-integration.png");
  });
});