import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-10/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-manual-booking.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as { cookie: string };
}

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3016",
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

async function fillGuestStay(page: Page, checkIn: string, checkOut: string) {
  await page.getByRole("textbox", { name: "Guest name", exact: true }).fill("Walk In Guest");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("walkin@example.test");
  await page.getByRole("textbox", { name: "Phone", exact: true }).fill("+94770000999");
  await fillDate(page, "Check-in", checkIn);
  await fillDate(page, "Check-out", checkOut);
}

test.describe("Phase 10 real manual booking", () => {
  test("desktop manual booking flow", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Desktop manual booking flow");

    const unauth = await page.request.post("/api/admin/reservations", {
      data: { preview: true },
    });
    expect(unauth.status()).toBe(401);

    await openIsolatedAdmin(page, "/admin/reservations/new");
    await expect(page.getByRole("heading", { name: "New reservation" })).toBeVisible();
    await expect(page.getByText(/Multi-room and entire-villa bookings cannot be created/)).toBeVisible();
    await shot(page, "01-manual-booking-form.png");

    await fillGuestStay(page, "2026-11-20", "2026-11-23");
    await page.getByRole("button", { name: "Check availability and price" }).click();
    await expect(page.getByTestId("manual-booking-preview")).toBeVisible();
    await expect(page.getByText("Available")).toBeVisible();
    await shot(page, "02-availability.png");
    await expect(page.getByText("Quoted total USD 300.00")).toBeVisible();
    await expect(page.getByText("Taxes: Not recorded")).toBeVisible();
    await page.getByLabel("Price decision").selectOption("record_staff_adjustment");
    await page.getByLabel("Adjusted total").fill("280");
    await page.getByLabel("Adjustment reason").fill("Walk-in goodwill");
    await expect(page.getByLabel("Adjustment reason")).toHaveValue("Walk-in goodwill");
    await shot(page, "03-quote.png");
    await page.getByLabel("Price decision").selectOption("use_quoted_price");

    await fillDate(page, "Check-in", "2026-11-10");
    await fillDate(page, "Check-out", "2026-11-12");
    await page.getByRole("button", { name: "Check availability and price" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByText("Reservation could not be created")).toBeVisible();
    await shot(page, "04-conflict.png");

    await fillDate(page, "Check-in", "2026-11-20");
    await fillDate(page, "Check-out", "2026-11-23");
    await page.getByRole("button", { name: "Check availability and price" }).click();
    await expect(page.getByText("Quoted total USD 300.00")).toBeVisible();
    await page.getByLabel("Internal notes").fill("Created from the isolated manual booking flow.");
    await page.getByRole("button", { name: "Create reservation" }).click();
    await expect(page.getByRole("heading", { name: /reservation details/i })).toBeVisible();
    await expect(page.getByText("Walk In Guest").first()).toBeVisible();
    await shot(page, "05-success.png");
  });

  test("mobile manual booking form", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-chrome", "Mobile manual booking form");
    await openIsolatedAdmin(page, "/admin/reservations/new");
    await expect(page.getByRole("heading", { name: "New reservation" })).toBeVisible();
    await expect(page.getByLabel("Guest name")).toBeVisible();
    await shot(page, "06-mobile-form.png");
  });
});
