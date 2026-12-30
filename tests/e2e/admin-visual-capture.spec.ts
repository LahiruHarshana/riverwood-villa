import path from "node:path";
import { test, expect } from "./fixtures/admin";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-03/screenshots");

async function shot(page: import("@playwright/test").Page, fileName: string) {
  await page.screenshot({ path: path.join(screenshotDir, fileName), fullPage: true });
}

test.describe.configure({ mode: "serial" });

test.describe("Admin visual capture (browser API fixtures)", () => {
  test.beforeEach(({ }, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop-chrome",
      "Screenshots use explicit viewports from the desktop project only"
    );
  });

  test("capture required desktop and mobile screenshots", async ({ page, openAdmin }) => {
    test.slow();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/login");
    await shot(page, "01-login-desktop.png");

    await openAdmin("/admin");
    await expect(page.locator("h1.admin-page-title", { hasText: "Dashboard" })).toBeVisible();
    await shot(page, "02-dashboard-desktop.png");
    await shot(page, "04-sidebar-expanded.png");

    await page.getByRole("button", { name: /collapse sidebar/i }).click();
    await page.waitForTimeout(250);
    await shot(page, "05-sidebar-collapsed.png");

    await openAdmin("/admin/rooms");
    await shot(page, "06-rooms-desktop.png");

    await openAdmin("/admin/rooms/new");
    await shot(page, "08-room-create.png");

    await openAdmin("/admin/rooms/fixture-room-deluxe/edit");
    await shot(page, "09-room-edit.png");

    await openAdmin("/admin/bookings");
    await shot(page, "10-reservations-desktop.png");

    await openAdmin("/admin/bookings/fixture-booking-pending");
    await shot(page, "12-reservation-details.png");

    await page.setViewportSize({ width: 393, height: 852 });
    await openAdmin("/admin");
    await shot(page, "03-dashboard-mobile.png");

    await openAdmin("/admin/rooms");
    await shot(page, "07-rooms-mobile.png");

    await openAdmin("/admin/bookings");
    await shot(page, "11-reservations-mobile.png");

    await openAdmin("/admin/bookings/fixture-booking-pending");
    await shot(page, "13-reservation-details-mobile.png");

    await openAdmin("/admin");
    await page.getByRole("button", { name: /open navigation menu/i }).click();
    await page.waitForTimeout(200);
    await shot(page, "14-mobile-sidebar.png");

    await page.setViewportSize({ width: 768, height: 1024 });
    await openAdmin("/admin");
    await shot(page, "15-dashboard-tablet.png");
  });

  test("capture reservation action dialog", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/bookings/fixture-booking-pending");
    await page.getByRole("button", { name: "Cancel reservation" }).click();
    await expect(page.getByRole("heading", { name: "Confirm status change" })).toBeVisible();
    await expect(page.getByText(/Change this reservation from pending to cancelled/i)).toBeVisible();
    await shot(page, "18-reservation-confirm-dialog.png");
  });

  test("capture empty states", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms");
    await page.unroute("**/api/admin/**");
    await page.route("**/api/admin/rooms**", async (route) =>
      route.fulfill({ status: 200, body: JSON.stringify({ rooms: [] }) })
    );
    await page.reload();
    await expect(page.getByText(/no room types yet/i)).toBeVisible();
    await shot(page, "16-room-empty-state.png");

    await openAdmin("/admin/bookings");
    await page.unroute("**/api/admin/**");
    await page.route("**/api/admin/bookings**", async (route) =>
      route.fulfill({ status: 200, body: JSON.stringify({ bookings: [] }) })
    );
    await page.route("**/api/admin/reservations**", async (route) =>
      route.fulfill({ status: 200, body: JSON.stringify({ bookings: [], reservations: [], total: 0 }) })
    );
    await page.reload();
    await expect(page.getByText(/no reservations yet/i)).toBeVisible();
    await shot(page, "17-reservation-empty-state.png");
  });

  test("capture public smoke screenshots", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await shot(page, "19-public-homepage.png");
    await page.goto("/rooms");
    await shot(page, "20-public-rooms.png");
  });
});