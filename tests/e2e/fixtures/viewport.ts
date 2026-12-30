import type { Page } from "@playwright/test";

export async function openAdminNavIfMobile(page: Page) {
  const menuButton = page.getByRole("button", { name: /open navigation menu/i });
  if (await menuButton.isVisible()) {
    await menuButton.click();
  }
}

export function adminMain(page: Page) {
  return page.locator(".admin-page-wrapper");
}

export function listedItem(page: Page, label: string) {
  return adminMain(page).getByText(label, { exact: true });
}

export function visibleListedItem(page: Page, label: string) {
  return listedItem(page, label).and(page.locator(":visible"));
}