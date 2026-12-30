import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { test, expect, type Locator, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-07a/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-rates.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as { cookie: string; dbName: string; uri: string };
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

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3011",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto(pathName);
}

async function shot(page: Page, name: string, options?: { fullPage?: boolean }) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: path.join(screenshotDir, name),
    fullPage: options?.fullPage ?? true,
    animations: "disabled",
  });
}

async function shotSection(page: Page, name: string, locator: Locator) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  await locator.evaluate((el) => {
    const top = el.getBoundingClientRect().top + window.scrollY - 96;
    window.scrollTo(0, Math.max(0, top));
  });
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: false, animations: "disabled" });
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

async function createPlanThroughUi(
  page: Page,
  input: {
    template: string;
    name: string;
    code: string;
    pricingMode?: string;
    parentName?: string;
    percent?: string;
    amount?: string;
    direction?: string;
    minAdvance?: string;
    minNights?: string;
    meal?: string;
  }
) {
  await openIsolatedAdmin(page, "/admin/rates/plans/new");
  await expect(page.getByRole("heading", { name: "Create Rate Plan" })).toBeVisible();
  await page.getByRole("button", { name: input.template }).click();
  await page.locator('input').nth(0).fill(input.name);
  await page.getByLabel("Unique internal code").fill(input.code);
  await page.getByRole("button", { name: /save and continue/i }).click();
  await expect(page.getByRole("heading", { name: "Accommodation" })).toBeVisible();
  await page.getByRole("checkbox", { name: /Deluxe River View Double Room/ }).check();
  await page.getByRole("button", { name: /save and continue/i }).click();
  await expect(page.getByRole("heading", { name: "Pricing" })).toBeVisible({ timeout: 15000 });
  if (input.pricingMode) {
    await page.getByLabel("Pricing mode").selectOption(input.pricingMode);
  }
  if (input.parentName) {
    const parentValue = await page.getByLabel("Parent plan").locator("option", { hasText: input.parentName }).first().getAttribute("value");
    if (!parentValue) throw new Error(`Parent plan ${input.parentName} was not listed.`);
    await page.getByLabel("Parent plan").selectOption(parentValue);
  }
  if (input.direction) await page.getByLabel("Adjustment direction").selectOption(input.direction);
  if (input.percent) await page.getByLabel("Percentage adjustment").fill(input.percent);
  if (input.amount) await page.getByLabel("Fixed adjustment amount").fill(input.amount);
  await page.getByRole("button", { name: /save and continue/i }).click();
  if (input.meal) {
    await page.getByLabel("Meal arrangement").selectOption(input.meal);
  }
  await page.getByRole("button", { name: /save and continue/i }).click();
  await page.locator("select").nth(0).selectOption("non_refundable");
  await page.getByRole("button", { name: /save and continue/i }).click();
  if (input.minAdvance) await page.getByLabel("Minimum advance booking days").fill(input.minAdvance);
  if (input.minNights) await page.getByLabel("Minimum nights").fill(input.minNights);
  await page.getByRole("button", { name: /save and continue/i }).click();
  await expect(page.getByRole("heading", { name: "Review and Save" })).toBeVisible();
  await page.getByRole("button", { name: /save configuration/i }).click();
  await expect(page).toHaveURL(/\/admin\/rates\/plans\/[a-f0-9]+$/, { timeout: 20000 });
}

test.describe("Phase 07A real rate plan APIs", () => {
  test("creates, persists, previews and protects rate plans", async ({ page }, testInfo) => {
    const mobile = testInfo.project.name.includes("mobile");
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await withMongo(async (db) => {
      await db.collection("ratePlans").deleteMany({});
      await db.collection("ratePlanEvents").deleteMany({});
      await db.collection("rooms").updateOne({ slug: "deluxe-river-view-double-room" }, { $set: { pricePerNight: 100 } });
    });

    await openIsolatedAdmin(page, "/admin/rates/plans");
    await expect(page.getByRole("heading", { name: "Rate Plans" })).toBeVisible();
    await expect(page.getByTestId("rate-plan-config-notice")).toBeVisible();

    await openIsolatedAdmin(page, "/admin/rates/plans/new");
    await expect(page.getByTestId("rate-plan-templates")).toBeVisible();
    if (!mobile) await shot(page, "03-rate-plan-templates.png");

    await page.getByRole("button", { name: "Standard Rate" }).click();
    await expect(page.getByTestId("rate-step-general")).toBeVisible();
    await page.getByLabel("Public rate plan name").fill("Standard Rate");
    await page.getByLabel("Internal name").fill("Standard Rate");
    await page.getByLabel("Unique internal code").fill("STANDARD");
    if (!mobile) await shot(page, "04-general-information.png");
    else await shot(page, "23-mobile-rate-wizard.png");

    await page.getByRole("button", { name: /save draft/i }).click();
    await expect(page.getByText(/Last saved/i)).toBeVisible({ timeout: 20000 });
    const draftUrl = page.url();
    await page.goto(draftUrl);
    await expect(page.getByLabel("Public rate plan name")).toHaveValue("Standard Rate");

    await page.getByRole("button", { name: /2\. Accommodation/ }).click();
    await page.getByRole("checkbox", { name: /Deluxe River View Double Room/ }).check();
    if (!mobile) await shot(page, "05-room-applicability.png");
    await page.getByRole("button", { name: /save and continue/i }).click();
    await expect(page.getByTestId("rate-step-pricing")).toBeVisible();
    await page.getByLabel("Pricing mode").selectOption("independent");
    await page.getByLabel(/Independent nightly price/).fill("100");
    if (!mobile) await shot(page, "06-independent-pricing.png");
    await page.getByLabel("Pricing mode").selectOption("room_base");
    await page.getByRole("button", { name: /save draft/i }).click();
    await page.getByRole("button", { name: /4\. Meals and Inclusions/ }).click();
    if (!mobile) await shot(page, "09-meal-inclusions.png");
    await page.getByRole("button", { name: /5\. Cancellation and Payment/ }).click();
    await page.locator("select").first().selectOption("non_refundable");
    if (!mobile) {
      await shotSection(page, "10-cancellation-policy.png", page.getByRole("heading", { name: "Cancellation and Payment" }));
      await shotSection(page, "11-payment-policy.png", page.getByLabel("Prepayment"));
    }
    await page.getByRole("button", { name: /6\. Booking Rules/ }).click();
    if (!mobile) await shot(page, "12-booking-restrictions.png");
    await page.getByRole("button", { name: /7\. Review and Save/ }).click();
    await expect(page.getByText(/Server nightly USD 100\.00/)).toBeVisible({ timeout: 15000 });
    if (!mobile) await shot(page, "13-review-rate-plan.png");
    await page.getByRole("button", { name: /save configuration/i }).click();
    await expect(page.getByRole("heading", { name: "Standard Rate" })).toBeVisible({ timeout: 20000 });
    if (!mobile) await shot(page, "14-rate-plan-details.png");

    await page.getByRole("button", { name: /activate configuration/i }).click();
    await expect(page.getByText("Active configuration")).toBeVisible({ timeout: 15000 });

    const standardId = page.url().split("/").pop()!;

    await createPlanThroughUi(page, {
      template: "Non-refundable",
      name: "Non-refundable",
      code: "NONREF",
      pricingMode: "derived_percent",
      parentName: "Standard Rate",
      direction: "decrease",
      percent: "15",
    });
    if (!mobile) {
      await openIsolatedAdmin(page, "/admin/rates/plans");
      await page.getByRole("link", { name: "Non-refundable", exact: true }).first().click();
      await expect(page.getByRole("heading", { name: "Non-refundable" })).toBeVisible();
      await page.getByRole("link", { name: /edit rate plan/i }).click();
      await page.getByRole("button", { name: /3\. Pricing/ }).click();
      await expect(page.getByLabel("Percentage adjustment")).toHaveValue("15");
      await shot(page, "07-derived-percentage.png");
    }

    await createPlanThroughUi(page, {
      template: "Breakfast Included",
      name: "Breakfast Included",
      code: "BREAKFAST",
      pricingMode: "derived_fixed",
      parentName: "Standard Rate",
      direction: "increase",
      amount: "15",
      meal: "breakfast",
    });
    if (!mobile) {
      await openIsolatedAdmin(page, "/admin/rates/plans");
      await page.getByRole("link", { name: "Breakfast Included", exact: true }).first().click();
      await expect(page.getByRole("heading", { name: "Breakfast Included" })).toBeVisible();
      await page.getByRole("link", { name: /edit rate plan/i }).click();
      await page.getByRole("button", { name: /3\. Pricing/ }).click();
      await expect(page.getByLabel("Fixed adjustment amount")).toHaveValue("15");
      await shot(page, "08-derived-fixed-amount.png");
    }

    await createPlanThroughUi(page, {
      template: "Early Bird",
      name: "Early Bird",
      code: "EARLYBIRD",
      pricingMode: "derived_percent",
      parentName: "Standard Rate",
      direction: "decrease",
      percent: "20",
      minAdvance: "30",
    });
    await createPlanThroughUi(page, {
      template: "Long Stay",
      name: "Long Stay",
      code: "LONGSTAY",
      pricingMode: "derived_percent",
      parentName: "Standard Rate",
      direction: "decrease",
      percent: "25",
      minNights: "7",
    });

    for (const name of ["Non-refundable", "Breakfast Included", "Early Bird", "Long Stay"]) {
      await openIsolatedAdmin(page, "/admin/rates/plans");
      await page.getByRole("link", { name, exact: true }).first().click();
      await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 15000 });
      await page.getByRole("button", { name: /activate configuration/i }).click();
      await expect(page.getByText("Active configuration")).toBeVisible({ timeout: 15000 });
    }

    await openIsolatedAdmin(page, "/admin/rates/plans");
    await expect(page.getByRole("link", { name: "Standard Rate" })).toBeVisible();
    if (!mobile) {
      await page.locator(".rate-plan-actions-menu").first().evaluate((el: HTMLDetailsElement) => {
        el.open = true;
      });
      await shot(page, "01-rate-plans-desktop.png");
    }
    else await shot(page, "02-rate-plans-mobile.png");

    await openIsolatedAdmin(page, `/admin/rates/plans/${standardId}`);
    if (!mobile) await shotSection(page, "15-rate-dependencies.png", page.getByTestId("rate-dependencies"));

    await openIsolatedAdmin(page, "/admin/rates/preview");
    await expect(page.getByRole("heading", { name: "Pricing Preview" })).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: /calculate preview/i })).toBeEnabled({ timeout: 20000 });
    await expect(page.getByRole("checkbox").first()).toBeVisible({ timeout: 20000 });
    await fillDate(page, "Check-in", "2026-08-10");
    await fillDate(page, "Check-out", "2026-08-13");
    await fillDate(page, "Booking date", "2026-07-01");
    await page.getByRole("button", { name: /calculate preview/i }).click();
    await expect(page.getByTestId("pricing-preview-results")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Total USD 300.00", { exact: true })).toBeVisible();
    await expect(page.getByText("Total USD 255.00", { exact: true })).toBeVisible();
    await expect(page.getByText("Total USD 345.00", { exact: true })).toBeVisible();
    if (!mobile) {
      await shot(page, "16-pricing-preview.png");
      await shotSection(page, "17-rate-comparison.png", page.getByTestId("rate-comparison-table"));
    } else {
      await shot(page, "24-mobile-pricing-preview.png");
    }

    await openIsolatedAdmin(page, `/admin/rates/plans/${standardId}/edit`);
    await page.getByRole("button", { name: /5\. Cancellation and Payment/ }).click();
    await page.getByLabel("Prepayment").selectOption("percent_deposit");
    await page.getByLabel("Deposit percent").fill("20");
    await page.getByRole("button", { name: /7\. Review and Save/ }).click();
    await page.getByRole("button", { name: /save configuration/i }).click();
    await expect(page.getByRole("heading", { name: "Standard Rate" })).toBeVisible({ timeout: 20000 });

    await openIsolatedAdmin(page, "/admin/rates/preview");
    await expect(page.getByRole("heading", { name: "Pricing Preview" })).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: /calculate preview/i })).toBeEnabled({ timeout: 20000 });
    await expect(page.getByRole("checkbox").first()).toBeVisible({ timeout: 20000 });
    await fillDate(page, "Check-in", "2026-08-10");
    await fillDate(page, "Check-out", "2026-08-13");
    await fillDate(page, "Booking date", "2026-07-01");
    await page.getByRole("button", { name: /calculate preview/i }).click();
    await expect(page.getByTestId("pricing-preview-results")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Deposit USD 60.00")).toBeVisible({ timeout: 20000 });
    if (!mobile) await shot(page, "19-deposit-preview.png");

    await fillDate(page, "Booking date", "2026-08-01");
    await page.getByRole("button", { name: /calculate preview/i }).click();
    await expect(page.getByTestId("ineligible-rate").first()).toBeVisible();
    if (!mobile) await shot(page, "18-ineligible-rate-plan.png");

    await withMongo(async (db) => {
      await db.collection("rooms").updateOne({ slug: "deluxe-river-view-double-room" }, { $set: { pricePerNight: 120 } });
    });
    await fillDate(page, "Booking date", "2026-07-01");
    await page.getByRole("button", { name: /calculate preview/i }).click();
    await expect(page.getByText("Total USD 360.00", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Total USD 306.00", { exact: true })).toBeVisible();
    if (!mobile) await shot(page, "20-parent-price-updated.png");

    const historical = await withMongo((db) => db.collection("bookings").findOne({ guestName: "Historical Guest" }));
    expect(historical?.totalPrice).toBe(300);

    const writes = await withMongo(async (db) => ({
      bookings: await db.collection("bookings").countDocuments(),
      roomBlocks: await db.collection("roomBlocks").countDocuments(),
      inventoryNights: await db.collection("inventoryNights").countDocuments(),
    }));
    expect(writes.bookings).toBe(1);
    expect(writes.roomBlocks).toBe(0);
    expect(writes.inventoryNights).toBe(0);

    await openIsolatedAdmin(page, `/admin/rates/plans/${standardId}/edit`);
    await page.getByRole("button", { name: /3\. Pricing/ }).click();
    await page.getByLabel("Pricing mode").selectOption("derived_percent");
    const childOption = page.getByLabel("Parent plan").locator("option", { hasText: "Non-refundable" });
    if (await childOption.count()) {
      const childValue = await childOption.first().getAttribute("value");
      if (childValue) await page.getByLabel("Parent plan").selectOption(childValue);
      await page.getByLabel("Adjustment direction").selectOption("decrease");
      await page.getByLabel("Percentage adjustment").fill("5");
      await page.getByRole("button", { name: /save draft/i }).click();
      await expect(page.getByTestId("rate-plan-validation")).toBeVisible({ timeout: 15000 });
      if (!mobile) await shot(page, "21-circular-dependency-error.png");
    }

    await openIsolatedAdmin(page, `/admin/rates/plans/${standardId}`);
    await page.getByRole("button", { name: /^Archive$/ }).click();
    await expect(page.getByTestId("rate-plan-action-error")).toBeVisible({ timeout: 15000 });
    if (!mobile) await shot(page, "22-archive-dependency-warning.png");

    await openIsolatedAdmin(page, "/admin/rates/plans/new");
    await page.getByRole("button", { name: "Custom Rate" }).click();
    await page.getByRole("button", { name: /2\. Accommodation/ }).click();
    const villaBox = page.getByRole("checkbox", { name: /Entire Villa/ });
    if (await villaBox.count()) {
      await villaBox.check();
      if (!mobile) await shot(page, "25-villa-rate-configuration.png");
    }

    if (!mobile) {
      for (const size of [
        { width: 1920, height: 1080 },
        { width: 1440, height: 900 },
        { width: 1280, height: 800 },
        { width: 1024, height: 768 },
        { width: 768, height: 1024 },
      ]) {
        await page.setViewportSize(size);
        await openIsolatedAdmin(page, "/admin/rates/plans");
        await expect(page.getByRole("heading", { name: "Rate Plans" })).toBeVisible();
        await openIsolatedAdmin(page, "/admin/rates/preview");
        await expect(page.getByRole("heading", { name: "Pricing Preview" })).toBeVisible();
      }
    } else {
      for (const size of [
        { width: 393, height: 852 },
        { width: 375, height: 812 },
      ]) {
        await page.setViewportSize(size);
        await openIsolatedAdmin(page, "/admin/rates/plans");
        await expect(page.getByRole("heading", { name: "Rate Plans" })).toBeVisible();
        await openIsolatedAdmin(page, "/admin/rates/plans/new");
        await expect(page.getByTestId("rate-plan-templates")).toBeVisible();
      }
    }

    expect(errors.filter((item) => !/favicon/i.test(item))).toEqual([]);
  });
});
