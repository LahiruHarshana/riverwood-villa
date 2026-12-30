import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-08/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-calendar.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as { cookie: string; dbName: string; uri: string };
}

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3013",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto(pathName);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const style = await page.addStyleTag({
    content:
      ".admin-ops-sidebar, .admin-ops-topbar, .admin-topbar, .calendar-sticky-label, .calendar-grid thead th { position: static !important; }",
  });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector(".calendar-scroll")?.scrollTo(0, 0);
  });
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: true, animations: "disabled" });
  await style.evaluate((node) => node.parentNode?.removeChild(node));
}

async function withMongo<T>(fn: (db: ReturnType<MongoClient["db"]>) => Promise<T>): Promise<T> {
  const { uri, dbName } = isolatedState();
  const client = new MongoClient(uri);
  await client.connect();
  try {
    return await fn(client.db(dbName));
  } finally {
    await client.close();
  }
}

async function api(page: Page, pathName: string, init?: { method?: string; data?: unknown }) {
  const { cookie } = isolatedState();
  return page.request.fetch(pathName, {
    method: init?.method || "GET",
    data: init?.data,
    headers: {
      cookie: `__session=${cookie}`,
      "content-type": "application/json",
    },
  });
}

const policies = {
  mealPlan: {
    arrangement: "room_only",
    displayName: "Room only",
    includedMeals: [],
    guestDescription: "",
    internalNotes: "",
    includedInNightlyRate: true,
    supplement: { enabled: false, amountMinor: null, currency: null, chargeBasis: null },
  },
  cancellationPolicy: {
    type: "free",
    windows: [],
    noShow: { penaltyType: "none", percentBps: null, amountMinor: null, currency: null },
    cutoffTime: null,
    guestSummary: "Free cancellation for isolated testing.",
  },
  paymentPolicy: {
    eligibleMethods: ["pay_at_property", "bank_transfer"],
    prepayment: "none",
    depositPercentBps: null,
    depositAmountMinor: null,
    depositCurrency: null,
    depositDueDaysBeforeArrival: null,
    instructionsSummary: "",
  },
};

test.describe("Phase 08 real calendar", () => {
  test("rejects unauthenticated calendar access", async ({ request }) => {
    const response = await request.get("/api/admin/rates/calendar");
    expect(response.status()).toBeGreaterThanOrEqual(401);
  });

  test("operates the rates and availability calendar against isolated MongoDB", async ({ page }, testInfo) => {
    const mobile = testInfo.project.name.includes("mobile");
    const room = await withMongo((db) => db.collection("rooms").findOne({ slug: "deluxe-river-view-double-room" }));
    expect(room?._id).toBeTruthy();
    const roomTypeId = String(room!._id);

    const planRes = await api(page, "/api/admin/rate-plans", {
      method: "POST",
      data: {
        publicName: mobile ? "Standard Rate 08 Mobile" : "Standard Rate 08",
        code: `STD_08_${mobile ? "M" : "D"}`,
        pricingMode: "room_base",
        applicableRoomTypeIds: [roomTypeId],
        ...policies,
      },
    });
    expect(planRes.ok()).toBeTruthy();
    const planBody = await planRes.json();
    const planId = planBody.plan.id as string;
    const activate = await api(page, `/api/admin/rate-plans/${planId}/activate`, {
      method: "POST",
      data: { version: planBody.plan.version },
    });
    expect(activate.ok()).toBeTruthy();

    await api(page, "/api/admin/seasonal-rates", {
      method: "POST",
      data: {
        name: mobile ? "Peak Mobile" : "Peak Desktop",
        code: `PEAK_08_${mobile ? "M" : "D"}`,
        startDate: "2026-08-11",
        endDate: "2026-08-11",
        applicableRoomTypeIds: [roomTypeId],
        applicableRatePlanIds: [planId],
        adjustmentType: "fixed_nightly",
        amountMajor: 150,
        currency: "USD",
        lifecycleStatus: "active",
      },
    });

    await openIsolatedAdmin(page, "/admin/rates/calendar");
    await expect(page.getByRole("heading", { name: "Rates & Availability Calendar" })).toBeVisible();
    await page.getByLabel("Date", { exact: true }).fill("2026-08-10");
    await expect(page.getByText("Inventory V2 is disabled")).toBeVisible();
    if (!mobile) {
      await expect(page.getByRole("columnheader").filter({ hasText: /^10/ })).toBeVisible();
    } else {
      await expect(page.getByLabel("Mobile date")).toHaveValue("2026-08-10");
    }

    if (!mobile) {
      await page.setViewportSize({ width: 1600, height: 1000 });
      await expect(page.getByLabel("Rates and availability grid")).toBeVisible();
      await shot(page, "01-calendar-desktop.png");
      await expect(page.getByRole("columnheader").nth(14)).toBeAttached();
      await page.setViewportSize({ width: 3400, height: 1400 });
      const wideStyle = await page.addStyleTag({
        content: `
          .admin-ops-sidebar { display: none !important; }
          html, body, .admin-app, .admin-ops-app, .admin-ops-layout, .admin-main, .admin-ops-main, .admin-page-wrapper, .rates-calendar-page, .calendar-scroll, main {
            overflow: visible !important;
            max-width: none !important;
          }
          .calendar-sticky-label, .calendar-grid thead th { position: static !important; }
        `,
      });
      const gridMetrics = await page.locator(".calendar-grid").evaluate((el) => ({
        width: el.getBoundingClientRect().width,
        columns: el.querySelectorAll("thead th").length,
        lastHeader: el.querySelector("thead th:last-child")?.textContent || "",
      }));
      expect(gridMetrics.columns).toBe(15);
      expect(gridMetrics.lastHeader).toContain("23");
      expect(gridMetrics.width).toBeGreaterThan(1800);
      await page.locator(".calendar-grid").screenshot({
        path: path.join(screenshotDir, "02-calendar-14-days.png"),
        animations: "disabled",
      });
      await wideStyle.evaluate((node) => node.parentNode?.removeChild(node));
      await page.setViewportSize({ width: 1600, height: 1000 });

      await page.getByRole("button", { name: /Collapse Deluxe/ }).click();
      await page.getByRole("button", { name: /Expand Deluxe/ }).click();
      await shot(page, "03-room-group-expanded.png");

      await page.getByLabel("Room type filter").selectOption(roomTypeId);
      await page.getByLabel("Rate plan filter").selectOption(planId);
      await page.getByLabel("Room type filter").selectOption("");
      await page.getByLabel("Rate plan filter").selectOption("");

      await page.getByRole("button", { name: /USD 100.00/ }).first().click();
      await expect(page.getByRole("dialog", { name: "Rate editor" })).toBeVisible();
      await expect(page.getByText("Rate source details")).toBeVisible();
      await shot(page, "04-rate-source-details.png");
      await page.getByLabel("Override amount").fill("180");
      await shot(page, "05-single-rate-editor.png");
      await page.getByRole("button", { name: "Preview", exact: true }).click();
      await page.getByRole("button", { name: "Save override" }).click();
      await expect(page.getByRole("dialog", { name: "Rate editor" })).toHaveCount(0);
      await shot(page, "06-daily-override-saved.png");

      await page.getByRole("button", { name: /USD 180.00/ }).first().click();
      await page.getByRole("button", { name: "Remove override" }).click();
      await expect(page.getByRole("dialog", { name: "Rate editor" })).toHaveCount(0);

      await page.getByLabel("Range start").fill("2026-08-10");
      await page.getByLabel("Range end").fill("2026-08-12");
      await page.getByRole("button", { name: "Select date range" }).click();
      await shot(page, "07-date-range-selection.png");
      await page.getByLabel(room?.name || "Deluxe River View Double Room").check();
      await page.getByLabel(mobile ? "Standard Rate 08 Mobile" : "Standard Rate 08").check();
      await page.getByRole("button", { name: "Preview bulk update" }).click();
      await expect(page.getByTestId("bulk-preview")).toBeVisible();
      await shot(page, "08-bulk-rate-preview.png");
      await page.getByRole("button", { name: "Confirm bulk update" }).click();
      await expect(page.getByText(/Bulk update applied/)).toBeVisible();
      await shot(page, "09-bulk-update-success.png");

      const stale = await api(page, "/api/admin/rates/calendar/bulk-preview", {
        method: "POST",
        data: {
          roomTypeIds: [roomTypeId],
          ratePlanIds: [planId],
          dates: ["2026-08-16"],
          operation: "set_fixed",
          amountMajor: 200,
          currency: "USD",
        },
      });
      const staleBody = await stale.json();
      await api(page, "/api/admin/daily-overrides", {
        method: "POST",
        data: { roomTypeId, ratePlanId: planId, dateKey: "2026-08-16", amountMajor: 175, currency: "USD" },
      });
      const conflict = await api(page, "/api/admin/rates/calendar/bulk-apply", {
        method: "POST",
        data: {
          roomTypeIds: [roomTypeId],
          ratePlanIds: [planId],
          dates: ["2026-08-16"],
          operation: "set_fixed",
          amountMajor: 200,
          currency: "USD",
          previewFingerprint: staleBody.fingerprint,
          idempotencyKey: "e2e-stale-preview",
          confirm: true,
        },
      });
      expect(conflict.status()).toBe(409);
      await page.getByLabel("Range start").fill("2026-08-16");
      await page.getByLabel("Range end").fill("2026-08-16");
      await page.getByRole("button", { name: "Select date range" }).click();
      await page.getByLabel("Bulk operation").selectOption("set_fixed");
      await page.getByLabel("Bulk amount").fill("200");
      await page.getByRole("button", { name: "Preview bulk update" }).click();
      await expect(page.getByTestId("bulk-preview")).toBeVisible();
      await api(page, "/api/admin/daily-overrides", {
        method: "POST",
        data: { roomTypeId, ratePlanId: planId, dateKey: "2026-08-16", amountMajor: 190, currency: "USD" },
      });
      await page.getByRole("button", { name: "Confirm bulk update" }).click();
      await expect(page.locator(".calendar-conflict")).toContainText(/changed|Reload|preview/i);
      await shot(page, "10-bulk-version-conflict.png");
      await page.getByRole("button", { name: "Refresh and re-preview" }).click();

      await page.getByLabel("Range start").fill("2026-08-10");
      await page.getByLabel("Range end").fill("2026-08-12");
      await page.getByRole("button", { name: "Select date range" }).click();
      await page.getByLabel("Restriction start").fill("2026-08-10");
      await page.getByLabel("Restriction end").fill("2026-08-12");
      await page.getByLabel("Minimum stay").fill("3");
      await shot(page, "11-minimum-stay-editor.png");
      await page.getByLabel("Stop sell").check();
      await shot(page, "12-stop-sell-configuration.png");
      await page.getByLabel("Closed to arrival").check();
      await page.getByLabel("Closed to departure").check();
      await shot(page, "13-cta-ctd-restrictions.png");
      await page.getByRole("button", { name: "Save restrictions" }).click();
      await expect(page.getByText(/Restrictions saved/)).toBeVisible();
      await expect(page.getByRole("row", { name: /Minimum stay/ }).first()).toContainText("3");
      await expect(page.getByRole("row", { name: /Stop sell/ }).first()).toContainText("Stop sell");
      await expect(page.getByRole("row", { name: /^CTA/ }).first()).toContainText("CTA");
      await expect(page.getByRole("row", { name: /^CTD/ }).first()).toContainText("CTD");

      await page.getByRole("button", { name: "Inspect" }).first().click();
      await expect(page.getByText(/Inventory breakdown/)).toBeVisible();
      await shot(page, "14-inventory-breakdown.png");
      await expect(page.getByText(/Unmapped or unverified inventory/)).toBeVisible();
      await page.getByLabel("Entire villa").check();
      await page.getByRole("button", { name: "Inspect" }).first().click();
      await expect(page.getByText(/Unmapped or unverified inventory/)).toBeVisible();
      await shot(page, "16-unmapped-inventory-warning.png");
      await page.getByLabel("Entire villa").uncheck();

      const units = await withMongo((db) => db.collection("roomUnits").find({}).toArray());
      await withMongo((db) =>
        db.collection("villaConfigurations").updateOne(
          {},
          {
            $set: {
              includedUnitIds: units.map((unit) => unit._id),
              mappingApproved: true,
              enabled: false,
              basePriceMinor: 40000,
              currency: "USD",
            },
          }
        )
      );
      await page.getByRole("button", { name: "Refresh", exact: true }).click();
      await page.getByRole("button", { name: "Inspect" }).first().click();
      await expect(page.getByRole("button", { name: /Entire Villa/ })).toBeVisible();
      await expect(page.getByText(/shared inventory|included/i).first()).toBeVisible();
      await shot(page, "15-entire-villa-shared-inventory.png");

      await page.getByRole("button", { name: "Load change history" }).click();
      await expect(page.getByText(/bulk_apply/).first()).toBeVisible();
      await shot(page, "17-calendar-change-history.png");

      await page.setViewportSize({ width: 1024, height: 768 });
      await page.addStyleTag({
        content:
          ".calendar-sticky-label, .calendar-grid thead th, .admin-ops-topbar, .admin-topbar, .admin-ops-sidebar, aside, nav { position: static !important; }",
      });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(screenshotDir, "20-calendar-tablet.png"), fullPage: false, animations: "disabled" });
    } else {
      await expect(page.getByLabel("Mobile date")).toBeVisible();
      await page.getByLabel("Mobile date").selectOption("2026-08-10");
      await shot(page, "18-calendar-mobile.png");
      await page.getByRole("button", { name: /Standard Rate 08 Mobile/ }).click();
      await expect(page.getByRole("dialog", { name: "Rate editor" })).toBeVisible();
      await shot(page, "19-mobile-rate-editor.png");
      await page.getByLabel("Override amount").fill("180");
      await page.getByRole("button", { name: "Save override" }).click();
    }

    const historical = await withMongo((db) => db.collection("bookings").findOne({ guestName: "Historical Guest" }));
    expect(historical?.totalPrice).toBe(300);
    const calendarApi = await api(page, "/api/admin/rates/calendar?startDate=2026-08-10&view=14");
    expect(calendarApi.ok()).toBeTruthy();
    const calendarBody = await calendarApi.json();
    expect(calendarBody.inventoryV2Enabled).toBe(false);
    expect(calendarBody.publicRatePlansActivated).toBe(false);
    const deluxe = calendarBody.groups.find((group: { id: string }) => group.id === roomTypeId);
    const blockedNight = deluxe.inventory.find((row: { dateKey: string }) => row.dateKey === "2026-08-12");
    expect(blockedNight.legacyLiveAvailable).toBe(0);
  });
});
