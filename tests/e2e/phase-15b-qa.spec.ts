import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-15b/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-phase15.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as {
    cookie: string;
    config: string;
    flags: { INVENTORY_V2: string; PUBLIC_BOOKING_V2: string; PUBLIC_RATE_PLANS: string };
  };
}

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3021",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto(pathName);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({
    path: path.join(screenshotDir, name),
    fullPage: false,
    animations: "disabled",
  });
}

function viewportName(project: string) {
  if (project.includes("mobile")) return "mobile";
  if (project.includes("tablet")) return "tablet";
  return "desktop";
}

test.describe("Phase 15B responsive closure", () => {
  test("keeps reservation payment, balance, status and search usable", async ({ page }, testInfo) => {
    const state = isolatedState();
    test.skip(state.config !== "B", "Admin reservation layout is verified in config B");
    const viewport = viewportName(testInfo.project.name);
    await openIsolatedAdmin(page, "/admin/reservations");
    await expect(page.getByRole("heading", { name: "Reservations" })).toBeVisible({ timeout: 20000 });
    const search = page.getByLabel("Search guest, reference, email, or phone");
    await expect(search).toBeVisible();
    const placeholder = await search.getAttribute("placeholder");
    expect(placeholder).toBe("Search reservations");
    const box = await search.boundingBox();
    expect(box?.width || 0).toBeGreaterThan(160);

    if (viewport === "desktop") {
      await expect(page.getByTestId("reservation-desktop-table")).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Payment" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Balance" })).toBeVisible();
    } else {
      const cards = page.getByTestId("reservation-responsive-cards");
      await expect(cards).toBeVisible();
      await expect(cards.getByText("Payment").first()).toBeVisible();
      await expect(cards.getByText("Balance").first()).toBeVisible();
      await expect(cards.getByText("Confirmed").first()).toBeVisible();
      await cards.scrollIntoViewIfNeeded();
    }
    await shot(page, `B-${viewport}-reservations.png`);
  });

  test("keeps mapping status and timeline guest names usable", async ({ page }, testInfo) => {
    const state = isolatedState();
    test.skip(state.config !== "C", "Mapping and timeline are verified in config C");
    const viewport = viewportName(testInfo.project.name);

    await openIsolatedAdmin(page, "/admin/rooms/mapping");
    await expect(page.getByRole("heading", { name: "Inventory Mapping" })).toBeVisible({ timeout: 20000 });
    if (viewport === "mobile") {
      await expect(page.getByTestId("mapping-mobile-cards")).toBeVisible();
      await expect(page.getByTestId("mapping-mobile-cards").getByText("Approved").first()).toBeVisible();
    } else {
      await expect(page.getByText("Approved").first()).toBeVisible();
    }
    await shot(page, `C-${viewport}-mapping.png`);

    await openIsolatedAdmin(page, "/admin/reservations/calendar?startDate=2027-01-05&view=multiweek");
    await expect(page.getByRole("heading", { name: "Reservation calendar" })).toBeVisible({ timeout: 20000 });
    if (viewport === "desktop") {
      await expect(page.getByText("Historical Guest").first()).toBeVisible();
    } else {
      await expect(page.getByTestId("timeline-mobile")).toBeVisible();
      await expect(page.getByTestId("timeline-mobile").getByText(/Historical Guest|Phase Fifteen Guest/).first()).toBeVisible();
    }
    await shot(page, `C-${viewport}-timeline.png`);
  });

  test("covers the public rooms hero with the mobile menu overlay", async ({ page }, testInfo) => {
    const state = isolatedState();
    test.skip(state.config !== "A", "Public menu overlay is verified in config A");
    test.skip(!testInfo.project.name.includes("mobile"), "Mobile menu overlay check");
    await page.goto("/rooms");
    await expect(page.getByRole("heading", { name: /Rooms at Riverwood Villa/i })).toBeVisible({ timeout: 20000 });
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
    const overlay = page.locator(".mp-mobile-panel.is-open");
    await expect(overlay).toBeVisible();
    const overlayBox = await overlay.boundingBox();
    const viewport = page.viewportSize();
    expect(overlayBox?.height || 0).toBeGreaterThan((viewport?.height || 0) - 8);
    expect(overlayBox?.width || 0).toBeGreaterThan((viewport?.width || 0) - 8);
    const covered = await page.evaluate(() => {
      const heading = document.querySelector("h1");
      const panel = document.querySelector(".mp-mobile-panel.is-open");
      if (!heading || !panel) return { covered: false, background: "" };
      const headingBox = heading.getBoundingClientRect();
      const top = document.elementFromPoint(headingBox.left + 12, headingBox.top + 12);
      return {
        covered: Boolean(top && (panel === top || panel.contains(top))),
        background: getComputedStyle(panel).backgroundColor,
      };
    });
    expect(covered.covered).toBe(true);
    expect(covered.background).toBe("rgb(16, 34, 25)");
    await shot(page, "A-mobile-menu-overlay.png");
  });
});
