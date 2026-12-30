import { test, expect } from "./fixtures/admin";
import { visibleListedItem } from "./fixtures/viewport";
test.describe("Admin reservations (API fixtures)", () => {
  test("filters and search preserve URL parameters", async ({ page, openAdmin }) => {
    await openAdmin("/admin/bookings");
    await page.getByRole("tab", { name: "Pending" }).click();
    await expect(page).toHaveURL(/status=pending/);

    await page.getByLabel("Search guest, reference, email, or phone").fill("Amaya");
    await expect(page).toHaveURL(/q=Amaya/);
    await expect(visibleListedItem(page, "Amaya Perera")).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page).not.toHaveURL(/q=/);
  });

  test("reservation detail and composer render", async ({ page, openAdmin }) => {
    await openAdmin("/admin/bookings/fixture-booking-pending");
    await expect(page.getByRole("heading", { name: /reservation details/i })).toBeVisible();
    await expect(page.locator(".admin-info-row").filter({ hasText: "Amaya Perera" }).first()).toBeVisible();
    await expect(page.getByText(/payment status: not recorded/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /send on whatsapp/i })).toBeVisible();
  });

  test("reservations alias detail route reuses page", async ({ page, openAdmin }) => {
    await openAdmin("/admin/reservations/fixture-booking-confirmed");
    await expect(page.locator(".admin-info-row").filter({ hasText: "Jordan Smith" }).first()).toBeVisible();
  });
});