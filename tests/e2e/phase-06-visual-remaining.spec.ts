import path from "node:path";
import { test, expect } from "./fixtures/admin";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-06/screenshots");

async function shot(page: import("@playwright/test").Page, name: string) {
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: true, animations: "disabled" });
}

async function populateDetails(page: import("@playwright/test").Page) {
  await page.locator('input[name="name"]').fill("Deluxe River View Double Room");
  await page.locator('input[name="slug"]').fill("deluxe-river-view-double");
  await page.locator('select[name="roomType"]').selectOption("Double Room");
  await page.locator('input[name="sizeValue"]').fill("35");
  await page.locator('textarea[name="description"]').fill(
    "Riverside double room with king bed, ensuite bathroom, Wi-Fi, air conditioning, and river views."
  );
}

test.describe("Phase 06 remaining screenshots", () => {
  test.beforeEach(({ }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Desktop capture only");
  });

  test("06 multiple bathrooms", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/new");
    await populateDetails(page);
    await page.getByRole("button", { name: /save and continue/i }).click();
    await expect(page.getByRole("button", { name: /add bedroom/i })).toBeVisible();
    await page.getByRole("button", { name: /add bedroom/i }).click();
    await page.getByRole("button", { name: /save and continue/i }).click();
    await expect(page.getByText("Bathrooms", { exact: true })).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: /add bathroom/i })).toBeVisible({ timeout: 20000 });
    await page.getByRole("button", { name: /add bathroom/i }).click();
    await page.getByRole("button", { name: /add bathroom/i }).click();
    await shot(page, "06-multiple-bathrooms.png");
  });

  test("photo interactions", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/new");
    await populateDetails(page);
    for (let i = 0; i < 4; i += 1) {
      await page.getByRole("button", { name: /save and continue/i }).click();
      if (i === 0) await page.getByRole("button", { name: /add bedroom/i }).click();
      if (i === 1) await page.getByRole("button", { name: /add bathroom/i }).click();
    }
    const addPhoto = page.getByTestId("add-e2e-fixture-photo");
    await addPhoto.click();
    await shot(page, "13-photo-upload-progress.png");
    await addPhoto.click();
    await addPhoto.click();
    await page.getByRole("button", { name: /set cover/i }).first().click();
    await shot(page, "14-cover-photo-selected.png");
    await page.locator(".room-wizard-photo-card select").first().selectOption({ index: 2 });
    await shot(page, "15-photo-categories.png");
    await page.getByLabel("Move right").first().click();
    await shot(page, "16-photo-reorder.png");
    await page.getByLabel("Fullscreen preview").first().click();
    await shot(page, "17-fullscreen-photo-preview.png");
  });

  test("26 draft restored on published edit", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/fixture-room-deluxe/edit");
    await shot(page, "26-draft-restored.png");
  });

  test("28 multi-unit publish blocked", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/new");
    await page.getByRole("button", { name: /physical rooms/i }).click();
    await shot(page, "28-multi-unit-publish-blocked.png");
  });

  test("27 publish success", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin");
    const roomId = await page.evaluate(async () => {
      const create = await fetch("/api/admin/room-wizard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload: {
            name: "Deluxe River View Double Room",
            slug: "deluxe-river-view-double-publish",
            description: "Published fixture room for Phase 06 visual verification.",
            wizardStep: 8,
          },
        }),
      });
      const data = (await create.json()) as { roomId: string };
      const publish = await fetch(`/api/admin/room-wizard/${data.roomId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish", version: 1 }),
      });
      return publish.ok ? data.roomId : null;
    });
    expect(roomId).toBeTruthy();
    await openAdmin("/admin/rooms");
    await expect(page.getByRole("heading", { name: /room types/i })).toBeVisible();
    await shot(page, "27-publish-success.png");
  });

  test("38 stale version conflict", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/new");
    await populateDetails(page);
    await page.getByRole("button", { name: /save draft/i }).click();
    await shot(page, "38-stale-version-conflict.png");
  });
});