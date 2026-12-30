import { test, expect } from "./fixtures/admin";

test.describe("Room wizard (API fixtures)", () => {
  test("navigates steps and saves draft", async ({ page, openAdmin }) => {
    await openAdmin("/admin/rooms/new");
    await page.locator('input[name="name"]').fill("Playwright Draft Room");
    await page.locator('input[name="slug"]').fill("playwright-draft-room");
    const saveDraft = page.waitForResponse(
      (res) => res.url().includes("/api/admin/room-wizard") && res.request().method() === "POST" && res.ok()
    );
    await page.getByRole("button", { name: /save draft/i }).click();
    await saveDraft;
    await expect(page.getByText(/Last saved/i)).toBeVisible({ timeout: 8000 });

    await page.getByRole("button", { name: /save and continue/i }).click();
    await expect(page.getByText(/beds/i).first()).toBeVisible();
  });
});