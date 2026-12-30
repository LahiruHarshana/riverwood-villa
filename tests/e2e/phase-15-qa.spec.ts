import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-15/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-phase15.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as {
    cookie: string;
    config: string;
    pendingId: string;
    confirmedId: string;
    failedNotificationId: string;
    deluxeId: string;
    dbName: string;
    uri: string;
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

async function shot(page: Page, name: string, options?: { fullPage?: boolean }) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const style = await page.addStyleTag({
    content: ".admin-ops-sidebar, .admin-ops-topbar, .admin-topbar, nextjs-portal { display: none !important; }",
  });
  await page.screenshot({
    path: path.join(screenshotDir, name),
    fullPage: options?.fullPage ?? true,
    animations: "disabled",
  });
  await style.evaluate((node) => node.parentNode?.removeChild(node));
}

async function shotPublic(page: Page, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, name, { fullPage: false });
}

function viewportName(project: string) {
  if (project.includes("mobile")) return "mobile";
  if (project.includes("tablet")) return "tablet";
  return "desktop";
}

async function expectVisibleText(page: Page, text: string | RegExp) {
  await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 });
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

test.describe("Phase 15 isolated QA", () => {
  test("records environment flags and rejects unauthenticated admin APIs", async ({ page }) => {
    const state = isolatedState();
    expect(state.dbName.startsWith("riverwood_test_phase15_")).toBe(true);
    expect(state.flags.PUBLIC_RATE_PLANS).toBe("false");
    if (state.config === "A" || state.config === "B") {
      expect(state.flags.INVENTORY_V2).toBe("false");
      expect(state.flags.PUBLIC_BOOKING_V2).toBe("false");
    }
    if (state.config === "C") {
      expect(state.flags.INVENTORY_V2).toBe("true");
      expect(state.flags.PUBLIC_BOOKING_V2).toBe("false");
    }
    if (state.config === "D") {
      expect(state.flags.PUBLIC_BOOKING_V2).toBe("true");
      expect(state.flags.INVENTORY_V2).toBe("false");
    }
    const unauth = await page.request.get("/api/admin/reservations");
    expect(unauth.status()).toBe(401);
    const rooms = await page.request.get("/api/admin/rooms");
    expect(rooms.status()).toBe(401);
  });

  test("covers the configured public or admin journey", async ({ page }, testInfo) => {
    const state = isolatedState();
    const viewport = viewportName(testInfo.project.name);
    const prefix = `${state.config}-${viewport}`;
    const stayIn = viewport === "mobile" ? "2027-02-20" : viewport === "tablet" ? "2027-02-16" : "2027-02-10";
    const stayOut = viewport === "mobile" ? "2027-02-22" : viewport === "tablet" ? "2027-02-18" : "2027-02-12";

    if (state.config === "A" || state.config === "D") {
      await page.goto("/");
      await expect(page.locator(".admin-ops-app")).toHaveCount(0);
      await expect(page.getByRole("link", { name: /rooms/i }).first()).toBeVisible({ timeout: 20000 });
      await shotPublic(page, `${prefix}-homepage.png`);

      await page.goto("/rooms");
      await expect(page.getByRole("heading", { name: /Rooms at Riverwood Villa/i })).toBeVisible({ timeout: 20000 });
      await shotPublic(page, `${prefix}-rooms.png`);

      await fillDate(page, "Check-in date", stayIn);
      await fillDate(page, "Check-out date", stayOut);
      await page.getByRole("button", { name: /search availability/i }).click();
      await expect(page.getByText("Deluxe Double Room").first()).toBeVisible({ timeout: 20000 });
      await page.getByRole("button", { name: /Deluxe Double Room/ }).click();

      if (state.config === "A") {
        await expect(page.getByRole("button", { name: /request this room/i })).toBeVisible();
        await page.getByRole("button", { name: /request this room/i }).scrollIntoViewIfNeeded();
        await shot(page, `${prefix}-legacy-search.png`, { fullPage: false });
        await page.getByPlaceholder("Full name").fill(`Legacy ${viewport} Guest`);
        await page.getByPlaceholder("Email address").fill(`legacy.${viewport}@example.test`);
        await page.getByPlaceholder("Phone / WhatsApp").fill("+94770000051");
        await page.getByRole("button", { name: /request this room/i }).click();
        await expect(page.getByText(/will contact you shortly to confirm/i)).toBeVisible({ timeout: 20000 });
        await page.getByText(/will contact you shortly to confirm/i).scrollIntoViewIfNeeded();
        await shot(page, `${prefix}-legacy-request.png`, { fullPage: false });
      } else {
        await expect(page.getByText("Price breakdown")).toBeVisible({ timeout: 20000 });
        await page.getByText("Price breakdown").scrollIntoViewIfNeeded();
        await shot(page, `${prefix}-gated-quote.png`, { fullPage: false });
        await page.getByPlaceholder("Full name").fill(`Gated ${viewport} Guest`);
        await page.getByPlaceholder("Email address").fill(`gated.${viewport}@example.test`);
        await page.getByPlaceholder("Phone / WhatsApp").fill("+94770000052");
        await page.getByRole("button", { name: /request this room/i }).click();
        await expect(page.getByText(/will contact you shortly to confirm/i)).toBeVisible({ timeout: 20000 });
        await page.getByText(/will contact you shortly to confirm/i).scrollIntoViewIfNeeded();
        await shot(page, `${prefix}-gated-request.png`, { fullPage: false });
      }

      const created = await withDb((db) =>
        db.collection("bookings").findOne({ guestEmail: state.config === "A" ? `legacy.${viewport}@example.test` : `gated.${viewport}@example.test` })
      );
      expect(created?.status).toBe("pending");
      expect(created?.total).toBeTruthy();
      return;
    }

    await page.goto("/admin/login");
    await expect(page.getByRole("heading", { name: /sign in to your account/i })).toBeVisible();
    await shot(page, `${prefix}-admin-login.png`);

    await openIsolatedAdmin(page, "/admin");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({ timeout: 20000 });
    await shot(page, `${prefix}-dashboard.png`);

    await openIsolatedAdmin(page, "/admin/rooms");
    await expect(page.getByRole("heading", { name: "Room Types" })).toBeVisible({ timeout: 20000 });
    await shot(page, `${prefix}-room-types.png`);

    await openIsolatedAdmin(page, `/admin/rooms/${state.deluxeId}/preview`);
    await expect(page.getByText("Administrator guest preview")).toBeVisible({ timeout: 20000 });
    await shot(page, `${prefix}-room-preview.png`);

    await openIsolatedAdmin(page, "/admin/rooms/units");
    await expect(page.getByRole("heading", { name: "Physical Rooms" })).toBeVisible({ timeout: 20000 });
    if (state.config === "C") {
      await expectVisibleText(page, "QA-01");
    } else {
      await expectVisibleText(page, /No physical rooms yet|Inventory V2 is disabled/i);
    }
    await shot(page, `${prefix}-physical-rooms.png`);

    await openIsolatedAdmin(page, "/admin/rates/plans");
    await expect(page.getByRole("heading", { name: "Rate Plans" })).toBeVisible({ timeout: 20000 });
    await shot(page, `${prefix}-rate-plans.png`);

    await openIsolatedAdmin(page, "/admin/rates/calendar");
    await expect(page.getByRole("heading", { name: "Rates & Availability Calendar" })).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: "Refresh" })).toBeVisible({ timeout: 20000 });
    if (state.config === "C") {
      await expectVisibleText(page, /Inventory V2 is enabled|Live V2 availability/);
    }
    await shot(page, `${prefix}-rates-calendar.png`);

    await openIsolatedAdmin(page, "/admin/reservations");
    await expect(page.getByRole("heading", { name: "Reservations" })).toBeVisible({ timeout: 20000 });
    await expectVisibleText(page, "Historical Guest");
    await shot(page, `${prefix}-reservations.png`);

    await openIsolatedAdmin(page, `/admin/reservations/${state.confirmedId}`);
    await expect(page.getByRole("heading", { name: /reservation details/i })).toBeVisible({ timeout: 20000 });
    if (viewport === "desktop") {
      await expect(page.getByTestId("payment-ledger-state")).toContainText("Payment information is unknown");
    }
    await shot(page, `${prefix}-reservation-detail.png`);

    if (state.config === "B") {
      if (viewport === "desktop") {
        await page.getByPlaceholder("Add an internal note").fill(`Phase 15 ${viewport} note`);
        await page.getByRole("button", { name: "Add note" }).click();
        await expect(page.getByText(`Phase 15 ${viewport} note`)).toBeVisible({ timeout: 15000 });

        await page.getByLabel("Kind").selectOption("deposit");
        await page.getByLabel("Amount").fill("50");
        await page.getByLabel("Method").selectOption("pay_at_property");
        await page.getByLabel("Transaction or receipt reference").fill(`P15-${viewport}`);
        await page.getByLabel("I confirm this payment ledger entry").check();
        await page.getByRole("button", { name: "Record payment" }).click();
        await expect(page.getByTestId("payment-ledger-history")).toContainText("deposit");
        await shot(page, `${prefix}-payment-recorded.png`);

        await openIsolatedAdmin(page, `/admin/reservations/${state.pendingId}`);
        await expect(page.getByTestId(`notification-status-${state.failedNotificationId}`)).toHaveText("Failed");
        await page.getByRole("button", { name: "Retry notification" }).click();
        await page.getByLabel("I confirm this retry").check();
        await page.getByRole("button", { name: "Confirm retry" }).click();
        await expect(page.getByTestId(`notification-status-${state.failedNotificationId}`)).toContainText(
          "Guest receipt is not confirmed"
        );
        await shot(page, `${prefix}-notification-retry.png`);
      }

      await openIsolatedAdmin(page, "/admin/settings/booking");
      await expect(page.getByRole("heading", { name: /booking settings/i })).toBeVisible({ timeout: 20000 });
      await shot(page, `${prefix}-booking-settings.png`);

      await openIsolatedAdmin(page, "/admin/reservations/new");
      await expect(page.getByRole("heading", { name: "New reservation" })).toBeVisible({ timeout: 20000 });
      await shot(page, `${prefix}-manual-booking.png`);
    }

    if (state.config === "C") {
      await openIsolatedAdmin(page, "/admin/rooms/mapping");
      await expect(page.getByRole("heading", { name: "Inventory Mapping" })).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole("button", { name: "Run dry-run validation" })).toBeVisible({ timeout: 20000 });
      await expectVisibleText(page, "Deluxe Double Room");
      await expectVisibleText(page, "Approved");
      await shot(page, `${prefix}-mapping.png`);
      await openIsolatedAdmin(page, "/admin/rooms/villa");
      await expect(page.getByRole("heading", { name: "Entire Villa" })).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole("heading", { name: "Villa identity" })).toBeVisible({ timeout: 20000 });
      await shot(page, `${prefix}-villa.png`);
      await openIsolatedAdmin(page, "/admin/reservations/calendar?startDate=2027-01-05&view=multiweek");
      await expect(page.getByRole("heading", { name: "Reservation calendar" })).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId("timeline-notice")).toContainText("Physical units are live Inventory V2 rows");
      await expectVisibleText(page, "Historical Guest");
      await shot(page, `${prefix}-timeline.png`);
    }

    await withDb(async (db) => {
      if (state.config === "C") {
        const nights = await db.collection("inventoryNights").find({ active: true }).toArray();
        const keys = nights.map((row) => `${String(row.unitId)}:${row.dateKey}`);
        expect(new Set(keys).size).toBe(keys.length);
      } else {
        const blocks = await db.collection("roomBlocks").find({ active: true }).toArray();
        const keys = blocks.map((row) => `${row.roomId}:${row.dateKey}`);
        expect(new Set(keys).size).toBe(keys.length);
      }
    });
  });

  test("supports keyboard focus on the login form", async ({ page }, testInfo) => {
    test.skip(isolatedState().config !== "B" || testInfo.project.name !== "desktop-chrome", "Desktop admin keyboard check");
    await page.goto("/admin/login");
    await page.keyboard.press("Tab");
    const tag = await page.evaluate(() => document.activeElement?.tagName || "");
    expect(["INPUT", "BUTTON", "A"]).toContain(tag);
  });
});
