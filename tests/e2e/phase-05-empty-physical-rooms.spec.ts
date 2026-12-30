import path from "node:path";
import { test, expect } from "./fixtures/admin";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-05/screenshots");

test.use({ adminMocks: { emptyPhysicalRooms: true } });

test.describe("Phase 05 empty physical rooms", () => {
  test.beforeEach(({ }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chrome", "Capture uses desktop-chrome");
  });

  test("empty inventory list", async ({ page, openAdmin }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin("/admin/rooms/units");
    await expect(page.getByText(/no physical rooms/i)).toBeVisible();
    await expect(page.getByText("A01")).toHaveCount(0);
    await page.screenshot({
      path: path.join(screenshotDir, "21-physical-rooms-empty.png"),
      fullPage: true,
      animations: "disabled",
    });
  });
});