import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-12/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-booking-settings.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as { cookie: string };
}

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3018",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto(pathName);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const style = await page.addStyleTag({
    content: `
      .admin-ops-sidebar, .admin-ops-topbar, .admin-topbar { position: static !important; }
      @media (max-width: 767px) {
        .admin-ops-sidebar { display: none !important; }
        .admin-ops-layout, .admin-ops-main { min-height: 0 !important; }
      }
    `,
  });
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: true, animations: "disabled" });
  await style.evaluate((node) => node.parentNode?.removeChild(node));
}

test.describe("Phase 12 real booking settings", () => {
  test("desktop booking settings", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Desktop booking settings");

    const unauth = await page.request.get("/api/admin/settings/booking");
    expect(unauth.status()).toBe(401);

    await openIsolatedAdmin(page, "/admin/settings/booking");
    await expect(page.getByRole("heading", { name: "Booking settings" })).toBeVisible();
    await expect(page.getByTestId("settings-notice").first()).toContainText("does not activate Inventory V2");
    await expect(page.getByText("Not an active public-booking rule").first()).toBeVisible();
    await shot(page, "01-settings.png");

    await page.getByLabel("Minimum stay nights").fill("12");
    await page.getByLabel("Maximum stay nights").fill("3");
    await page.getByRole("button", { name: "Preview effective policy" }).click();
    await expect(page.getByTestId("settings-error")).toContainText(/Minimum stay|Invalid booking settings|maximum stay/i);
    await shot(page, "02-validation.png");

    await page.getByLabel("Minimum stay nights").fill("1");
    await page.getByLabel("Maximum stay nights").fill("30");
    await page.getByRole("button", { name: "Preview effective policy" }).click();
    await expect(page.getByTestId("settings-preview")).toContainText("Normal individual-room request");
    await expect(page.getByTestId("settings-preview-missing")).toContainText("USD to LKR");
    await shot(page, "03-preview.png");

    await page.getByLabel("Check-in time").fill("14:00");
    await page.getByLabel("Check-out time").fill("11:00");
    await page.getByLabel(/I confirm these changes/).check();
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByTestId("settings-history")).toContainText("checkInTime");
    await page.reload();
    await expect(page.getByLabel("Check-in time")).toHaveValue("14:00");
    await shot(page, "04-history.png");

    const current = await page.request.get("/api/admin/settings/booking");
    const payload = await current.json();
    const stale = await page.request.put("/api/admin/settings/booking", {
      data: {
        expectedVersion: 0,
        confirm: true,
        settings: payload.settings,
      },
    });
    expect(stale.status()).toBe(409);
  });

  test("mobile booking settings", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-chrome", "Mobile booking settings");
    await openIsolatedAdmin(page, "/admin/settings/booking");
    await expect(page.getByRole("heading", { name: "Booking settings" })).toBeVisible();
    await shot(page, "05-mobile-settings.png");
  });
});
