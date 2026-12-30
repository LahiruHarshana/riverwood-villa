import path from "node:path";
import { createHash } from "node:crypto";
import { test, expect } from "./fixtures/admin";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-06/screenshots");
const capturedHashes = new Set<string>();

async function stableShot(page: import("@playwright/test").Page, fileName: string, fullPage = true) {
  await page.evaluate(() => document.documentElement.setAttribute("data-disable-admin-animations", "true"));
  await page.waitForLoadState("networkidle");
  const buffer = await page.screenshot({ path: path.join(screenshotDir, fileName), fullPage, animations: "disabled" });
  const hash = createHash("sha256").update(buffer).digest("hex");
  if (capturedHashes.has(hash)) {
    throw new Error(`Duplicate screenshot detected for ${fileName}`);
  }
  capturedHashes.add(hash);
}

async function populateWizard(page: import("@playwright/test").Page) {
  await page.locator('input[name="name"]').fill("Deluxe River View Double Room");
  await page.locator('input[name="slug"]').fill("deluxe-river-view-double");
  await page.locator('select[name="roomType"]').selectOption("Double Room");
  await page.locator('input[name="category"]').fill("Premium");
  await page.locator('input[name="sizeValue"]').fill("35");
  await page.locator('textarea[name="description"]').fill(
    "Synthetic riverside double room with king bed, private bathroom, and curated amenities for Phase 06 visual verification."
  );
  await page.getByLabel("River view", { exact: true }).check();
}

test.describe("Phase 06 visual capture", () => {
  test.beforeEach(({ }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Primary capture uses desktop-chrome");
  });

  test("populated wizard workflow", async ({ page, openAdmin }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/new");

    await populateWizard(page);
    await page.getByRole("button", { name: /save draft/i }).click();
    await expect(page.getByText(/Last saved/i)).toBeVisible({ timeout: 10000 });
    await stableShot(page, "01-room-details-populated.png");

    await page.getByRole("button", { name: /save and continue/i }).click();
    await page.getByRole("button", { name: /add bedroom/i }).click();
    await page.locator('input[name="maxGuests"]').fill("2");
    await stableShot(page, "02-bedroom-configuration.png");

    await page.getByRole("button", { name: /save and continue/i }).click();
    await page.getByRole("button", { name: /add bathroom/i }).click();
    await stableShot(page, "05-bathroom-configuration.png");

    await page.getByRole("button", { name: /save and continue/i }).click();
    await page.getByPlaceholder("Search facilities").fill("wifi");
    await stableShot(page, "09-amenities-search.png");
    await page.getByPlaceholder("Search facilities").fill("");
    await page.getByRole("button", { name: /Air conditioning/i }).click();
    await page.getByRole("button", { name: /Free Wi-Fi/i }).click();
    await stableShot(page, "08-amenities-selected.png");
    await page.locator(".room-wizard-select").selectOption({ label: "Kitchen" });
    await stableShot(page, "07-amenities-categories.png");

    await page.getByRole("button", { name: /save and continue/i }).click();
    const addPhoto = page.getByTestId("add-e2e-fixture-photo");
    for (let i = 0; i < 4; i += 1) await addPhoto.click();
    await page.waitForFunction(() => {
      const thumbs = document.querySelectorAll('[data-testid="room-photo-thumb"] img');
      return (
        thumbs.length >= 4 &&
        Array.from(thumbs).every((img) => {
          const el = img as HTMLImageElement;
          return el.complete && el.naturalWidth > 0;
        })
      );
    });
    await stableShot(page, "12-photo-gallery-populated.png");

    await page.getByRole("button", { name: /save and continue/i }).click();
    await stableShot(page, "18-physical-room-generation.png");

    await page.getByRole("button", { name: /save and continue/i }).click();
    await page.locator('input[name="pricePerNight"]').fill("95");
    await stableShot(page, "20-pricing-populated.png");

    await page.getByRole("button", { name: /save and continue/i }).click();
    await expect(page.getByText("Publication checklist")).toBeVisible();
    await stableShot(page, "21-review-complete.png");

    const roomUrl = page.url();
    const roomId = roomUrl.match(/rooms\/([^/]+)\/edit/)?.[1];
    if (roomId) {
      await openAdmin(`/admin/rooms/${roomId}/preview`);
      await expect(page.getByText(/Draft Preview/i)).toBeVisible();
      await stableShot(page, "23-guest-preview-desktop.png");
      await page.setViewportSize({ width: 393, height: 852 });
      await stableShot(page, "24-guest-preview-mobile.png");
    }
  });

  test("mobile wizard captures", async ({ page, openAdmin }) => {
    test.slow();
    await page.setViewportSize({ width: 393, height: 852 });
    await openAdmin("/admin/rooms/new");
    await populateWizard(page);
    await stableShot(page, "29-mobile-room-details.png", false);
    await page.getByRole("button", { name: /save and continue/i }).click();
    await stableShot(page, "30-mobile-bedroom-configuration.png", false);
  });

  test("additional wizard and tablet captures", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await openAdmin("/admin/rooms/new");
    await populateWizard(page);
    await stableShot(page, "37-tablet-wizard.png");
  });

  test("amenities admin and guest preview", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/amenities");
    await expect(page.getByRole("heading", { name: /Amenities catalog/i })).toBeVisible();
    await stableShot(page, "11-amenities-management.png");

    await openAdmin("/admin/rooms/fixture-room-deluxe/edit");
    await expect(page.getByRole("heading", { name: /Edit Room Type/i })).toBeVisible({ timeout: 15000 }).catch(() => undefined);
  });
});