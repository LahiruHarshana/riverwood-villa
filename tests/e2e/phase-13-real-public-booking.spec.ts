import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-13/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-public-booking.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as {
    uri: string;
    dbName: string;
    deluxeId: string;
    gardenId: string;
  };
}

async function withDb<T>(fn: (db: ReturnType<MongoClient["db"]>) => Promise<T>) {
  const { uri, dbName } = isolatedState();
  const client = new MongoClient(uri);
  await client.connect();
  try {
    return await fn(client.db(dbName));
  } finally {
    await client.close();
  }
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: true, animations: "disabled" });
}

async function searchStay(page: Page, checkIn: string, checkOut: string) {
  await page.goto("/rooms");
  await expect(page.getByRole("group", { name: "Adults" })).toBeVisible();
  await page.getByLabel("Check-in date").fill(checkIn);
  await page.getByLabel("Check-out date").fill(checkOut);
  await page.getByRole("button", { name: /search availability/i }).click();
}

test.describe("Phase 13 real public booking", () => {
  test("completes a pending request and keeps marketing pages intact", async ({ page }, testInfo) => {
    const suffix = testInfo.project.name.includes("mobile") ? "mobile" : "desktop";
    await page.goto("/");
    await expect(page.locator(".admin-ops-app")).toHaveCount(0);
    await shot(page, `01-homepage-${suffix}.png`);

    await page.goto("/gallery");
    await expect(page.locator(".admin-ops-app")).toHaveCount(0);
    await shot(page, `02-gallery-${suffix}.png`);

    await page.goto("/rooms");
    await expect(page.locator(".admin-ops-app")).toHaveCount(0);
    await shot(page, `02b-rooms-${suffix}.png`);

    await page.goto("/contact");
    await expect(page.locator(".admin-ops-app")).toHaveCount(0);
    await shot(page, `02c-contact-${suffix}.png`);

    await searchStay(page, "2027-02-10", "2027-02-12");
    await expect(page.getByText(/available for 2 nights/i)).toBeVisible();
    await expect(page.getByText(/Multi-room booking is unavailable while Inventory V2 is off/i)).toBeVisible();
    await expect(page.getByText("Price breakdown")).toBeVisible();
    await expect(page.getByText(/Tax: not recorded/i)).toBeVisible();
    await shot(page, `03-quote-${suffix}.png`);

    await page.getByPlaceholder("Full name").fill("Phase Thirteen Guest");
    await page.getByPlaceholder("Email address").fill(`guest-${suffix}@example.test`);
    await page.getByPlaceholder("Phone / WhatsApp").fill("+94770001313");
    await page.getByLabel("Payment method").selectOption("pay_at_hotel");
    await page.getByRole("button", { name: /request this (room|stay)/i }).click();
    await expect(page.getByRole("heading", { name: /booking request sent/i })).toBeVisible();
    await expect(page.getByText(/will contact you shortly to confirm/i)).toBeVisible();
    await shot(page, `04-success-${suffix}.png`);
  });

  test("shows validation, stale quote, unavailable room and double-submit protection", async ({ page }, testInfo) => {
    const mobile = testInfo.project.name.includes("mobile");
    const staleIn = mobile ? "2027-05-10" : "2027-03-10";
    const staleOut = mobile ? "2027-05-12" : "2027-03-12";
    const blockedIn = mobile ? "2027-05-14" : "2027-03-14";
    const blockedOut = mobile ? "2027-05-16" : "2027-03-16";
    const doubleIn = mobile ? "2027-05-18" : "2027-03-18";
    const doubleOut = mobile ? "2027-05-20" : "2027-03-20";
    const suffix = mobile ? "mobile" : "desktop";

    await searchStay(page, staleIn, staleOut);
    await expect(page.getByText("Price breakdown")).toBeVisible();
    await page.getByRole("button", { name: /request this (room|stay)/i }).click();
    await expect(page.getByText(/Add your name, email, and phone number/i)).toBeVisible();
    await shot(page, `05-validation-${suffix}.png`);

    await withDb(async (db) => {
      await db.collection("rooms").updateOne({ slug: "deluxe-double-room" }, { $set: { pricePerNight: 175 } });
    });
    await page.getByPlaceholder("Full name").fill("Stale Quote Guest");
    await page.getByPlaceholder("Email address").fill("stale@example.test");
    await page.getByPlaceholder("Phone / WhatsApp").fill("+94770001314");
    await page.getByRole("button", { name: /request this (room|stay)/i }).click();
    await expect(page.getByText(/quote changed|updated price/i)).toBeVisible();
    await shot(page, `06-stale-quote-${suffix}.png`);

    await withDb(async (db) => {
      await db.collection("rooms").updateOne({ slug: "deluxe-double-room" }, { $set: { pricePerNight: 100 } });
    });

    await searchStay(page, blockedIn, blockedOut);
    await expect(page.getByText("Price breakdown")).toBeVisible();
    const { deluxeId } = isolatedState();
    await withDb(async (db) => {
      await db.collection("roomBlocks").insertMany([
        {
          roomId: deluxeId,
          dateKey: blockedIn,
          active: true,
        },
        {
          roomId: deluxeId,
          dateKey: mobile ? "2027-05-15" : "2027-03-15",
          active: true,
        },
      ]);
    });
    await page.getByPlaceholder("Full name").fill("Unavailable Guest");
    await page.getByPlaceholder("Email address").fill("unavailable@example.test");
    await page.getByPlaceholder("Phone / WhatsApp").fill("+94770001315");
    await page.getByRole("button", { name: /request this (room|stay)/i }).click();
    await expect(page.locator(".ms-note.is-error")).toContainText(/no longer available|Unable to quote|quote/i);
    await shot(page, `07-unavailable-${suffix}.png`);

    await searchStay(page, doubleIn, doubleOut);
    await expect(page.getByText("Price breakdown")).toBeVisible();
    await page.getByPlaceholder("Full name").fill("Double Submit Guest");
    await page.getByPlaceholder("Email address").fill(`double-${suffix}@example.test`);
    await page.getByPlaceholder("Phone / WhatsApp").fill("+94770001316");
    const submit = page.getByRole("button", { name: /request this (room|stay)/i });
    await expect(submit).toBeEnabled();
    await submit.evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await expect(page.getByRole("heading", { name: /booking request sent/i })).toBeVisible();
    const count = await withDb((db) => db.collection("bookings").countDocuments({ guestEmail: `double-${suffix}@example.test` }));
    expect(count).toBe(1);
  });

  test("preserves the legacy POST contract and rejects villa writes while V2 is off", async ({ request }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile"), "API compatibility is asserted once.");
    const { deluxeId } = isolatedState();
    const legacy = await request.post("/api/bookings", {
      data: {
        roomId: deluxeId,
        guestName: "Legacy Guest",
        guestEmail: "legacy@example.test",
        guestPhone: "+94770001317",
        checkIn: "2027-04-10",
        checkOut: "2027-04-12",
        guests: 2,
        paymentMethod: "pay_at_hotel",
      },
    });
    expect(legacy.status()).toBe(201);
    expect(await legacy.json()).toMatchObject({ status: "pending" });

    const villa = await request.post("/api/bookings", {
      data: {
        bookingMode: "entire_villa",
        guestName: "Villa Guest",
        guestEmail: "villa@example.test",
        guestPhone: "+94770001318",
        checkIn: "2027-04-14",
        checkOut: "2027-04-16",
        adults: 2,
      },
    });
    expect(villa.status()).toBe(503);

    const quote = await request.post("/api/quotes", {
      data: {
        checkIn: "2027-04-18",
        checkOut: "2027-04-20",
        adults: 2,
        roomId: deluxeId,
        currency: "LKR",
      },
    });
    expect(quote.status()).toBe(400);
    expect(await quote.json()).toMatchObject({ code: "EXCHANGE_RATE_REQUIRED" });
  });
});
