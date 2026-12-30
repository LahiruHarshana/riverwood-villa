import { test, expect } from "./fixtures/admin";
import { buildDashboardSummaryFixture } from "./fixtures/synthetic-data";

test.describe("Admin dashboard (API fixtures)", () => {
  test("shows live metrics from mocked summary", async ({ page, openAdmin }) => {
    await openAdmin("/admin");
    await expect(page.locator("h1.admin-page-title", { hasText: "Dashboard" })).toBeVisible();

    const summary = buildDashboardSummaryFixture();
    await expect(page.locator(".admin-metric-card-label", { hasText: "Total reservations" })).toBeVisible();
    await expect(page.locator(".admin-metric-card-label", { hasText: "Pending requests" })).toBeVisible();
    await expect(page.locator(".admin-metric-card-label", { hasText: "Active room listings" })).toBeVisible();
    await expect(page.locator(".admin-metric-card").first()).toContainText(String(summary.metrics.totalReservations));
    await expect(page.getByText("Website analytics")).toBeVisible();
    await expect(page.getByText(String(summary.analytics.viewsToday))).toBeVisible();
  });

  test("today's operations tabs switch content", async ({ page, openAdmin }) => {
    await openAdmin("/admin");
    await page.getByRole("button", { name: "Departures" }).click();
    await expect(page.locator(".admin-ops-tab.is-active", { hasText: "Departures" })).toBeVisible();
    const departuresGuest = page.getByText("Today Departure");
    await expect(departuresGuest.first()).toBeAttached();
    const mobileCard = page.locator(".md\\:hidden").getByText("Today Departure");
    const desktopCell = page.getByRole("cell", { name: "Today Departure" });
    await expect(mobileCard.or(desktopCell).first()).toBeVisible();
    await page.getByRole("button", { name: "Pending requests" }).first().click();
    await expect(
      page.locator(".md\\:hidden").getByText("Amaya Perera").or(page.getByRole("cell", { name: "Amaya Perera" })).first()
    ).toBeVisible();
  });
});