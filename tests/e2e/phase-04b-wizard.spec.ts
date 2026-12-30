import path from "node:path";
import crypto from "node:crypto";
import fs from "node:fs";
import { test, expect } from "./fixtures/admin";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-04b/screenshots");

const WIZARD_FIXTURE = {
  name: "Deluxe River View Double Room",
  internalName: "Deluxe River View Test",
  slug: "deluxe-river-view-double-test",
  sizeValue: 35,
  maxGuests: 2,
  pricePerNight: 95,
  imageUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg",
};

const STEP_ASSERTIONS = [
  { file: "01-wizard-room-details.png", heading: "Room Details", unique: 'input[name="name"]' },
  { file: "02-wizard-beds.png", heading: "Beds & Occupancy", unique: "text=Max guests" },
  { file: "03-wizard-bathrooms.png", heading: "Bathrooms", unique: "text=Add bathroom" },
  { file: "04-wizard-amenities.png", heading: "Facilities & Amenities", unique: 'input[placeholder="Search facilities"]' },
  { file: "05-wizard-photos.png", heading: "Photos", unique: '[data-testid="room-photo-manager"]' },
  { file: "06-wizard-physical-rooms.png", heading: "Physical Rooms", unique: "text=Generate room numbers" },
  { file: "07-wizard-pricing.png", heading: "Pricing & Policies", unique: "text=Base nightly rate" },
  { file: "08-wizard-review.png", heading: "Review & Publish", unique: "text=Publication checklist" },
] as const;

async function fillStep(page: import("@playwright/test").Page, stepIndex: number) {
  if (stepIndex === 0) {
    await page.locator('input[name="name"]').fill(WIZARD_FIXTURE.name);
    await page.locator('input[name="internalName"]').fill(WIZARD_FIXTURE.internalName);
    await page.locator('input[name="slug"]').fill(WIZARD_FIXTURE.slug);
    await page.locator('input[name="sizeValue"]').fill(String(WIZARD_FIXTURE.sizeValue));
    await page.locator('textarea[name="description"]').fill("Synthetic river view room for automated wizard verification.");
  }
  if (stepIndex === 1) {
    await page.getByRole("button", { name: /add bedroom/i }).click();
    await page.locator('input[name="maxGuests"]').fill(String(WIZARD_FIXTURE.maxGuests));
  }
  if (stepIndex === 2) {
    await page.getByRole("button", { name: /add bathroom/i }).click();
  }
  if (stepIndex === 3) {
    await page.getByRole("button", { name: /Free Wi-Fi/i }).click();
  }
  if (stepIndex === 6) {
    await page.locator('input[name="pricePerNight"]').fill(String(WIZARD_FIXTURE.pricePerNight));
  }
}

test.describe("Phase 04B wizard verification", () => {
  test.beforeEach(({ }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Wizard capture uses desktop project");
  });
  test.beforeAll(() => {
    fs.mkdirSync(screenshotDir, { recursive: true });
  });

  test("all eight wizard steps produce unique screenshots", async ({ page, openAdmin }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/new");

  const hashes = new Map<string, string>();

    for (let i = 0; i < STEP_ASSERTIONS.length; i++) {
      const spec = STEP_ASSERTIONS[i];
      if (i > 0) {
        await fillStep(page, i - 1);
        const continueResponse = page.waitForResponse(
          (res) =>
            res.url().includes("/api/admin/room-wizard") &&
            ["POST", "PATCH"].includes(res.request().method()) &&
            res.status() < 400
        );
        await page.getByRole("button", { name: /save and continue/i }).click();
        await continueResponse;
      } else {
        await fillStep(page, 0);
      }

      await expect(page.getByText(`Step ${String(i + 1).padStart(2, "0")} of 08`)).toBeVisible();
      await expect(page.locator(".room-wizard-title", { hasText: spec.heading })).toBeVisible();
      await expect(page.locator(spec.unique).first()).toBeVisible();

      await page.evaluate(() => document.documentElement.setAttribute("data-disable-admin-animations", "true"));
      const shotPath = path.join(screenshotDir, spec.file);
      await page.screenshot({ path: shotPath, fullPage: true, animations: "disabled" });
      const hash = crypto.createHash("sha256").update(fs.readFileSync(shotPath)).digest("hex");
      const duplicate = hashes.get(hash);
      expect(duplicate, `Screenshot ${spec.file} duplicates ${duplicate}`).toBeUndefined();
      hashes.set(hash, spec.file);
    }
  });

  test("validation blocks continue on step 1", async ({ page, openAdmin }) => {
    await openAdmin("/admin/rooms/new");
    await page.getByRole("button", { name: /save and continue/i }).click();
    await expect(page.getByText(/public room name|fix the highlighted/i).first()).toBeVisible();
    await expect(page.getByText("Step 01 of 08")).toBeVisible();
  });
});