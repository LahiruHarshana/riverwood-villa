import path from "node:path";
import { test, expect } from "./fixtures/admin";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-04a/screenshots");

async function stableShot(page: import("@playwright/test").Page, fileName: string) {
  await page.evaluate(() => document.documentElement.setAttribute("data-disable-admin-animations", "true"));
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(screenshotDir, fileName), fullPage: true, animations: "disabled" });
}

test.describe.configure({ mode: "serial" });

test.describe("Phase 04A visual capture", () => {
  test.beforeEach(({ }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Capture uses desktop-chrome project");
  });

  test("admin visual corrections", async ({ page, openAdmin }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });

    await openAdmin("/admin");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await stableShot(page, "02-dashboard-desktop.png");

    await page.setViewportSize({ width: 393, height: 852 });
    await openAdmin("/admin");
    await stableShot(page, "03-dashboard-mobile.png");

    await openAdmin("/admin");
    await page.getByRole("button", { name: /open navigation menu/i }).click();
    await expect(
      page.getByRole("navigation", { name: /administration navigation/i }).getByRole("link", { name: "Dashboard" })
    ).toBeVisible();
    await stableShot(page, "14-mobile-sidebar.png");

    await page.setViewportSize({ width: 768, height: 1024 });
    await openAdmin("/admin");
    await stableShot(page, "15-dashboard-tablet.png");

    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/bookings");
    await expect(page.getByText("Reservations").first()).toBeVisible();
    await stableShot(page, "10-reservations-desktop.png");

    await page.setViewportSize({ width: 393, height: 852 });
    await openAdmin("/admin/bookings");
    await expect(page.locator(".admin-booking-mobile-card").first()).toBeVisible();
    const viewport = page.viewportSize();
    const screenshot = await page.screenshot({ animations: "disabled" });
    expect(viewport?.width).toBe(393);
    expect(screenshot.length).toBeGreaterThan(1000);
    await stableShot(page, "11-reservations-mobile.png");

    await openAdmin("/admin/bookings/fixture-booking-lkr");
    await expect(page.getByText("LKR Guest", { exact: true }).first()).toBeVisible();
    await expect(page.locator("body")).toContainText(/LKR/);
    await stableShot(page, "12-reservation-details.png");

    await page.setViewportSize({ width: 393, height: 852 });
    await openAdmin("/admin/bookings/fixture-booking-lkr");
    await stableShot(page, "13-reservation-details-mobile.png");

    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/bookings/fixture-booking-pending");
    await page.getByRole("button", { name: "Cancel reservation" }).click();
    await expect(page.getByRole("heading", { name: "Confirm status change" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Keep current status" })).toBeVisible();
    await stableShot(page, "18-reservation-confirm-dialog.png");

    await openAdmin("/admin/rooms");
    await stableShot(page, "06-rooms-desktop.png");

    await openAdmin("/admin/rooms");
    await page.unroute("**/api/admin/**");
    await page.route("**/api/admin/rooms**", async (route) =>
      route.fulfill({ status: 200, body: JSON.stringify({ rooms: [] }) })
    );
    await page.reload();
    await expect(page.getByText(/no room types yet/i)).toBeVisible();
    await stableShot(page, "16-room-empty-state.png");
  });

  test("wizard step screenshots delegated to phase 04B spec", async () => {
    test.skip(true, "Use tests/e2e/phase-04b-wizard.spec.ts for verified wizard captures");
  });
});