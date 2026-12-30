import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-07b/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-rates.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as { cookie: string; dbName: string; uri: string };
}

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3012",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto(pathName);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: true, animations: "disabled" });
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

async function api(page: Page, pathName: string, init?: RequestInit) {
  const { cookie } = isolatedState();
  return page.request.fetch(pathName, {
    ...init,
    headers: {
      cookie: `__session=${cookie}`,
      "content-type": "application/json",
      ...(init?.headers || {}),
    },
  });
}

test.describe("Phase 07B dynamic pricing", () => {
  test("configures seasons, overrides, occupancy and nightly preview", async ({ page }, testInfo) => {
    const mobile = testInfo.project.name.includes("mobile");
    const room = await withMongo((db) => db.collection("rooms").findOne({ slug: "deluxe-river-view-double-room" }));
    expect(room?._id).toBeTruthy();
    const roomTypeId = String(room!._id);

    const peakStart = mobile ? "2026-09-08" : "2026-08-11";
    const peakEnd = mobile ? "2026-09-09" : "2026-08-12";
    const conflictStart = mobile ? "2026-09-09" : "2026-08-12";
    const conflictEnd = mobile ? "2026-09-10" : "2026-08-13";
    const overrideDate = mobile ? "2026-09-09" : "2026-08-12";
    const checkIn = mobile ? "2026-09-07" : "2026-08-10";
    const checkOut = mobile ? "2026-09-10" : "2026-08-13";

    const planRes = await api(page, "/api/admin/rate-plans", {
      method: "POST",
      data: {
        publicName: mobile ? "Standard Rate 07B Mobile" : "Standard Rate 07B",
        code: `STD_07B_${mobile ? "M" : "D"}`,
        pricingMode: "room_base",
        applicableRoomTypeIds: [roomTypeId],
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

    await openIsolatedAdmin(page, "/admin/rates/seasons/new");
    await expect(page.getByTestId("seasonal-rate-editor")).toBeVisible();
    await page.getByLabel("Season name").fill("Synthetic Peak");
    await page.getByLabel("Internal code").fill(`PEAK_${mobile ? "M" : "D"}`);
    await page.getByLabel("Start date").fill(peakStart);
    await page.getByLabel("End date").fill(peakEnd);
    await page.getByLabel("Season amount").fill("150");
    await page.getByLabel("Priority").fill("10");
    await page.getByRole("checkbox", { name: /Deluxe River View Double Room/ }).check();
    if (!mobile) await shot(page, "02-seasonal-rate-editor.png");
    await page.getByRole("button", { name: "Save and activate configuration" }).click();
    await expect(page.getByRole("heading", { name: /seasonal rate/i })).toBeVisible({ timeout: 15000 });
    await openIsolatedAdmin(page, "/admin/rates/seasons");
    await expect(page.getByTestId("seasonal-rate-list")).toBeVisible({ timeout: 15000 });
    if (!mobile) await shot(page, "01-seasonal-rate-list.png");

    await openIsolatedAdmin(page, "/admin/rates/seasons/new");
    await page.getByLabel("Season name").fill("Conflicting Peak");
    await page.getByLabel("Internal code").fill(`PEAK_CONFLICT_${mobile ? "M" : "D"}`);
    await page.getByLabel("Start date").fill(conflictStart);
    await page.getByLabel("End date").fill(conflictEnd);
    await page.getByLabel("Season amount").fill("160");
    await page.getByLabel("Priority").fill("10");
    await page.getByRole("checkbox", { name: /Deluxe River View Double Room/ }).check();
    await page.getByRole("button", { name: "Save and activate configuration" }).click();
    await expect(page.getByTestId("season-overlap-conflict")).toBeVisible({ timeout: 15000 });
    if (!mobile) await shot(page, "03-season-overlap-conflict.png");

    await openIsolatedAdmin(page, "/admin/rates/weekend");
    await expect(page.getByTestId("weekend-pricing-form")).toBeVisible();
    await page.getByLabel("Enable weekend pricing").check();
    await page.getByLabel("Weekend percent").fill("10");
    await page.getByLabel("Status").selectOption("active");
    await page.getByRole("button", { name: "Save weekend pricing" }).click();
    if (!mobile) await shot(page, "04-weekend-configuration.png");

    await openIsolatedAdmin(page, "/admin/rates/overrides");
    await expect(page.getByTestId("daily-override-form")).toBeVisible();
    await page.getByLabel("Override date").fill(overrideDate);
    await page.getByLabel("Fixed nightly rate").fill("180");
    await page.getByRole("button", { name: "Save override" }).click();
    await expect(page.getByTestId("daily-override-list").getByText(overrideDate)).toBeVisible({ timeout: 15000 });
    if (!mobile) await shot(page, "05-daily-override.png");

    await openIsolatedAdmin(page, "/admin/rates/occupancy");
    await expect(page.getByTestId("occupancy-pricing-form")).toBeVisible();
    await page.getByLabel("Additional adult charge").fill("10");
    await page.getByRole("button", { name: "Save occupancy rule" }).click();
    await expect(page.getByTestId("occupancy-rule-list")).toBeVisible({ timeout: 15000 });
    if (!mobile) await shot(page, "06-occupancy-configuration.png");

    await openIsolatedAdmin(page, "/admin/rates/preview");
    await expect(page.getByRole("heading", { name: "Pricing Preview" })).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: "Calculate preview" })).toBeEnabled({ timeout: 20000 });
    await page.getByLabel("Check-in").fill(checkIn);
    await expect(page.getByLabel("Check-in")).toHaveValue(checkIn);
    await page.getByLabel("Check-out").fill(checkOut);
    await expect(page.getByLabel("Check-out")).toHaveValue(checkOut);
    await page.getByLabel("Booking date").fill(mobile ? "2026-09-01" : "2026-08-01");
    await page.getByLabel("Guests").fill("4");
    await page.getByLabel("Adults").fill("4");
    await page.getByLabel("Children").fill("0");
    const planCheckbox = page.getByRole("checkbox", { name: mobile ? "Standard Rate 07B Mobile" : "Standard Rate 07B" });
    await expect(planCheckbox).toBeVisible({ timeout: 20000 });
    await planCheckbox.check();
    await page.getByRole("button", { name: "Calculate preview" }).click();
    await expect(page.getByTestId("stay-subtotal")).toHaveText("Stay subtotal USD 490.00", { timeout: 20000 });
    await expect(page.getByTestId("nightly-price-breakdown")).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("stay-subtotal")).toHaveText("Stay subtotal USD 490.00");
    if (!mobile) await shot(page, "07-nightly-price-breakdown.png");

    await withMongo(async (db) => {
      await db.collection("bookingSettings").updateOne({ _id: "default" }, { $set: { exchangeRates: [] } });
    });
    await page.getByLabel("Currency").selectOption("LKR");
    await page.getByRole("button", { name: "Calculate preview" }).click();
    await expect(page.getByText(/FX missing USD to LKR|Ineligible/)).toBeVisible({ timeout: 15000 });

    await withMongo(async (db) => {
      await db.collection("bookingSettings").updateOne(
        { _id: "default" },
        { $set: { exchangeRates: [{ from: "USD", to: "LKR", rate: "300", updatedAt: "2026-01-01T00:00:00.000Z" }] } }
      );
    });
    await page.getByRole("button", { name: "Calculate preview" }).click();
    await expect(page.getByTestId("preview-total")).toBeVisible({ timeout: 15000 });
    if (!mobile) await shot(page, "08-usd-lkr-preview.png");

    if (mobile) {
      await shot(page, "09-mobile-pricing-screen.png");
    }

    const writes = await withMongo(async (db) => ({
      bookings: await db.collection("bookings").countDocuments(),
      inventoryNights: await db.collection("inventoryNights").countDocuments(),
    }));
    expect(writes.bookings).toBe(1);
    expect(writes.inventoryNights).toBe(0);
  });
});
