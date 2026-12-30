import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-09/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-reservations.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as {
    cookie: string;
    pendingId: string;
    confirmedId: string;
  };
}

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3014",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto(pathName);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const style = await page.addStyleTag({
    content: ".admin-ops-sidebar, .admin-ops-topbar, .admin-topbar { position: static !important; }",
  });
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: true, animations: "disabled" });
  await style.evaluate((node) => node.parentNode?.removeChild(node));
}

test.describe("Phase 09 real reservation management", () => {
  test("desktop reservation operations", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Desktop reservation flow");
    const { pendingId } = isolatedState();

    const unauth = await page.request.get("/api/admin/reservations");
    expect(unauth.status()).toBe(401);

    await openIsolatedAdmin(page, "/admin/reservations");
    await expect(page.getByRole("heading", { name: "Reservations" })).toBeVisible();
    await expect(page.getByText("Amaya Perera").first()).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Status" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Payment" })).toBeVisible();
    await shot(page, "01-reservation-list.png");

    await page.getByLabel("Search guest, reference, email, or phone").fill("RW-ISO-PENDING");
    await expect(page).toHaveURL(/q=RW-ISO-PENDING/);
    await page.getByLabel("Arrival from").fill("2026-09-10");
    await expect(page).toHaveURL(/arrivalFrom=2026-09-10/);
    await expect(page.getByText("Showing 1 of 1 reservation")).toBeVisible();
    await expect(page.getByText("RW-ISO-PENDING").first()).toBeVisible();
    await expect(page.getByText("Amaya Perera").first()).toBeVisible();
    await expect(page.getByText("Conflict Guest")).toHaveCount(0);
    await expect(page.getByText("Search, filter and operate existing guest reservations.")).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Status" })).toBeVisible();
    await shot(page, "02-reservation-filters.png");

    await page.goto(`/admin/reservations/${pendingId}`);
    await expect(page.getByRole("heading", { name: /reservation details/i })).toBeVisible();
    await expect(page.getByText("Payment status: not recorded")).toBeVisible();
    await shot(page, "03-reservation-details.png");

    await page.getByRole("button", { name: "Confirm reservation" }).click();
    await expect(page.getByRole("heading", { name: "Confirm status change" })).toBeVisible();
    await shot(page, "04-status-confirmation.png");
    await page.getByRole("button", { name: "Confirm change" }).click();
    await expect(page.getByRole("heading", { name: "Confirm status change" })).toHaveCount(0);
    await expect(page.getByText("Confirmed").first()).toBeVisible();

    await expect(page.getByRole("button", { name: "Save guest details" })).toBeVisible();
    await expect(page.getByLabel("Guest name")).toBeVisible();
    await shot(page, "05-edit-form.png");

    await page.getByLabel("Check-in").fill("2026-09-14");
    await page.getByLabel("Check-out").fill("2026-09-16");
    await page.getByRole("button", { name: "Preview modification" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByText("Update could not be applied")).toBeVisible();
    await shot(page, "06-conflict-feedback.png");

    await page.getByLabel("Check-in").fill("2026-09-10");
    await page.getByLabel("Check-out").fill("2026-09-13");
    await page.getByPlaceholder("Add an internal note").fill("Guest requested a quiet room.");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.getByText("No internal notes recorded.")).toHaveCount(0);
    await expect(page.getByText("Guest requested a quiet room.")).toBeVisible();
    await expect(page.getByText("internal_note")).toBeVisible();
    await expect(page.getByText("Update could not be applied")).toHaveCount(0);
    await shot(page, "07-activity-history.png");
  });

  test("mobile reservation details", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-chrome", "Mobile reservation details");
    const { confirmedId } = isolatedState();
    await openIsolatedAdmin(page, "/admin/reservations");
    await expect(page.getByRole("heading", { name: "Reservations" })).toBeVisible();
    const mobileCard = page.locator(".admin-booking-mobile-card", { hasText: "Jordan Smith" });
    await mobileCard.scrollIntoViewIfNeeded();
    await expect(mobileCard).toBeVisible();
    await openIsolatedAdmin(page, `/admin/reservations/${confirmedId}`);
    await expect(page.getByRole("heading", { name: /reservation details/i })).toBeVisible();
    await expect(page.getByText("Jordan Smith").first()).toBeVisible();
    await shot(page, "08-mobile-details.png");
  });
});
