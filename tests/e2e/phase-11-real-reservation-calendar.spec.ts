import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-11/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-reservation-calendar.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as { cookie: string; pendingId: string };
}

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3017",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto(pathName);
}

async function fillDate(page: Page, label: string, value: string) {
  const field = page.getByLabel(label);
  await field.fill(value);
  if ((await field.inputValue()) !== value) {
    await field.evaluate((element, nextValue) => {
      const input = element as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, nextValue);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
  }
  await expect(field).toHaveValue(value);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const style = await page.addStyleTag({
    content: `
      .admin-ops-sidebar, .admin-ops-topbar, .admin-topbar, .timeline-corner, .timeline-row-label { position: static !important; }
      @media (max-width: 767px) {
        .admin-ops-sidebar { display: none !important; }
        .admin-ops-layout, .admin-ops-main { min-height: 0 !important; }
      }
    `,
  });
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: true, animations: "disabled" });
  await style.evaluate((node) => node.parentNode?.removeChild(node));
}

test.describe("Phase 11 real reservation calendar", () => {
  test("desktop reservation timeline", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Desktop reservation timeline");

    const unauth = await page.request.get("/api/admin/reservations/calendar?startDate=2026-11-10&view=week");
    expect(unauth.status()).toBe(401);

    await openIsolatedAdmin(page, "/admin/reservations/calendar?startDate=2026-11-10&view=multiweek");
    await expect(page.getByRole("heading", { name: "Reservation calendar" })).toBeVisible();
    await expect(page.getByTestId("timeline-notice")).toContainText("Inventory V2 is disabled");
    await expect(page.getByText("Physical unit not assigned").first()).toBeVisible();
    await expect(page.getByText("Pending Guest").first()).toBeVisible();
    await shot(page, "01-desktop-timeline.png");

    await page.getByLabel("Status").selectOption("confirmed");
    await expect(page.getByText("Confirmed Guest").first()).toBeVisible();
    await shot(page, "02-confirmed-filter.png");
    await page.getByLabel("Status").selectOption("");

    await fillDate(page, "Start date", "2026-11-12");
    await expect(page.getByText("Villa Guest").first()).toBeVisible();
    await expect(page.getByText("Maintenance").first()).toBeVisible();
    await shot(page, "03-block-and-villa.png");
    await page.getByLabel("Room type").selectOption({ label: "Family Room" });
    await expect(page.getByText("Family Room · Unmapped · No physical units recorded").first()).toBeVisible();
    await shot(page, "04-unmapped.png");
    await page.getByLabel("Room type").selectOption("");

    await fillDate(page, "Start date", "2026-11-10");
    await expect(page.getByText("Pending Guest").first()).toBeVisible();
    await page.getByText("Pending Guest").first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await fillDate(page, "Check-in", "2026-11-14");
    await fillDate(page, "Check-out", "2026-11-16");
    await page.getByRole("button", { name: "Preview date change" }).click();
    await expect(page.locator(".calendar-conflict")).toContainText(/conflict/i);
    await expect(page.getByRole("button", { name: "Confirm date change" })).toBeDisabled();
    await shot(page, "05-conflict.png");
    await page.getByRole("button", { name: "Close" }).click();

    await page.getByText("Confirmed Guest").first().click();
    await page.getByRole("link", { name: "Open reservation details" }).click();
    await expect(page.getByRole("heading", { name: /reservation details/i })).toBeVisible();
    await expect(page.getByText("Confirmed Guest").first()).toBeVisible();
  });

  test("tablet reservation timeline", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "tablet-chrome", "Tablet reservation timeline");
    await openIsolatedAdmin(page, "/admin/reservations/calendar?startDate=2026-11-10&view=week");
    await expect(page.getByRole("heading", { name: "Reservation calendar" })).toBeVisible();
    await shot(page, "06-tablet-timeline.png");
  });

  test("mobile reservation timeline", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-chrome", "Mobile reservation timeline");
    await openIsolatedAdmin(page, "/admin/reservations/calendar?startDate=2026-11-10&view=multiweek");
    await expect(page.getByRole("heading", { name: "Reservation calendar" })).toBeVisible();
    await expect(page.getByTestId("timeline-mobile")).toBeVisible();
    await expect(page.getByTestId("mobile-stay-RW-CAL-PENDING")).toBeVisible();
    await shot(page, "07-mobile-timeline.png");
  });
});
