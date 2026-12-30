import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-14/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-payments.json");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as {
    cookie: string;
    payableDesktopId: string;
    payableMobileId: string;
    failedDesktopNotificationId: string;
    failedMobileNotificationId: string;
  };
}

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3020",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto(pathName);
}

async function shot(page: Page, name: string, testId: string) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const style = await page.addStyleTag({
    content:
      ".admin-ops-sidebar, .admin-ops-topbar, .admin-topbar, nextjs-portal { display: none !important; } .admin-ops-main { padding-top: 0 !important; }",
  });
  const heading = testId === "notification-history" ? "Notification history" : "Payment ledger";
  const card = page.locator(".admin-ops-card").filter({ has: page.getByRole("heading", { name: heading }) }).first();
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: path.join(screenshotDir, name), animations: "disabled" });
  await style.evaluate((node) => node.parentNode?.removeChild(node));
}

test.describe("Phase 14 real payment and notification administration", () => {
  test("records payments, shows validation, reverses entries and retries notifications", async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === "mobile-chrome";
    const suffix = mobile ? "mobile" : "desktop";
    const state = isolatedState();
    const payableId = mobile ? state.payableMobileId : state.payableDesktopId;
    const failedNotificationId = mobile ? state.failedMobileNotificationId : state.failedDesktopNotificationId;

    const unauth = await page.request.get(`/api/admin/reservations/${payableId}/payments`);
    expect(unauth.status()).toBe(401);

    await openIsolatedAdmin(page, `/admin/reservations/${payableId}`);
    await expect(page.getByRole("heading", { name: /reservation details/i })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("payment-ledger-state")).toContainText("Payment information is unknown");
    await expect(page.getByText("Deposit due")).toHaveCount(0);
    await shot(page, `01-ledger-unknown-${suffix}.png`, "payment-ledger-state");

    await page.getByLabel("Kind").selectOption("deposit");
    await page.getByLabel("Amount").fill("100");
    await page.getByLabel("Method").selectOption("bank_transfer");
    await page.getByLabel("Transaction or receipt reference").fill(`RCPT-${suffix}`);
    await page.getByLabel("I confirm this payment ledger entry").check();
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByTestId("payment-ledger-history")).toContainText("deposit");
    await expect(page.getByTestId("payment-ledger-state")).toContainText("partially paid");
    await shot(page, `02-payment-recorded-${suffix}.png`, "payment-ledger-state");

    await page.getByLabel("Kind").selectOption("balance");
    await page.getByLabel("Amount").fill("250");
    await page.getByLabel("I confirm this payment ledger entry").check();
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByTestId("payment-validation-error")).toContainText("exceed the quoted total");
    await shot(page, `03-validation-error-${suffix}.png`, "payment-validation-error");

    await page.getByRole("button", { name: "Reverse entry" }).click();
    await page.getByLabel("Reason").fill("Recorded against the wrong receipt");
    await page.getByLabel("I confirm this reversal").check();
    await page.getByRole("button", { name: "Confirm reversal" }).click();
    await expect(page.getByText("Reversed by a later ledger entry.")).toBeVisible();
    await shot(page, `04-reversal-${suffix}.png`, "payment-ledger-state");

    await expect(page.getByTestId("notification-history")).toBeVisible();
    await expect(page.getByTestId(`notification-status-${failedNotificationId}`)).toHaveText("Failed");
    await expect(page.getByText("Manual WhatsApp actions stay in the guest composer below.")).toBeVisible();
    await shot(page, `05-notification-failed-${suffix}.png`, "notification-history");

    await page.getByRole("button", { name: "Retry notification" }).click();
    await page.getByLabel("I confirm this retry").check();
    await page.getByRole("button", { name: "Confirm retry" }).click();
    await expect(page.getByTestId(`notification-status-${failedNotificationId}`)).toContainText("Guest receipt is not confirmed");
    await shot(page, `06-notification-retry-${suffix}.png`, "notification-history");

    const retryAgain = await page.request.post(`/api/admin/notifications/${failedNotificationId}/retry`, {
      data: { confirm: true },
    });
    expect(retryAgain.status()).toBe(400);
  });
});
