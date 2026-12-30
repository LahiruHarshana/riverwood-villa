import { test, expect } from "@playwright/test";

test.describe("Admin login", () => {
  test("renders branded sign-in panel", async ({ page }) => {
    await page.goto("/admin/login");
    await expect(page.getByRole("heading", { name: /sign in to your account/i })).toBeVisible();
    await expect(page.getByPlaceholder(/admin@riverwood.com/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
    await expect(page.getByText(/restricted to authorized/i)).toBeVisible();
  });
});