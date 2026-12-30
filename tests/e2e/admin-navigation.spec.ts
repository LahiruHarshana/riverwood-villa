import { test, expect } from "./fixtures/admin";
import { openAdminNavIfMobile } from "./fixtures/viewport";

test.describe("Admin navigation (API fixtures)", () => {
  test("sidebar links route to reservations and rooms", async ({ page, openAdmin }) => {
    await openAdmin("/admin");
    await openAdminNavIfMobile(page);
    await page.getByRole("button", { name: /^Reservations/ }).click();
    await page.locator(".admin-nav-sublink", { hasText: "All Reservations" }).click();
    await expect(page).toHaveURL(/\/admin\/bookings/);
    await expect(page.getByRole("heading", { name: "Reservations" })).toBeVisible();

    await openAdminNavIfMobile(page);
    await page.getByRole("button", { name: /^Rooms & Units/ }).click();
    await page.getByRole("link", { name: "Room Types", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/rooms$/);
    await expect(page.getByRole("heading", { name: "Room Types" })).toBeVisible();
  });

  test("reservations alias path works", async ({ page, openAdmin }) => {
    await openAdmin("/admin/reservations?status=pending");
    await expect(page).toHaveURL(/\/admin\/reservations\?status=pending/);
    await expect(page.getByRole("heading", { name: "Reservations" })).toBeVisible();
  });
});