import fs from "node:fs";
import path from "node:path";
import { MongoClient, ObjectId } from "mongodb";
import { test, expect, type Browser, type Page } from "@playwright/test";

const screenshotDir = path.join(process.cwd(), "docs/riverwood-upgrade/phase-06c/screenshots");
const statePath = path.join(process.cwd(), ".tmp-isolated-e2e.json");
const failFlagPath = path.join(process.cwd(), ".tmp-isolated-fail-publish");

function isolatedState() {
  return JSON.parse(fs.readFileSync(statePath, "utf8")) as {
    cookie: string;
    dbName: string;
    uri: string;
  };
}

async function openIsolatedAdmin(page: Page, pathName: string) {
  const { cookie } = isolatedState();
  await page.context().addCookies([
    {
      name: "__session",
      value: cookie,
      url: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3010",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto(pathName);
}

async function shot(page: Page, name: string, options?: { fullPage?: boolean }) {
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({
    path: path.join(screenshotDir, name),
    fullPage: options?.fullPage ?? true,
    animations: "disabled",
  });
}

async function withMongo<T>(fn: (db: ReturnType<MongoClient["db"]>) => Promise<T>): Promise<T> {
  const { uri, dbName } = isolatedState();
  const client = new MongoClient(uri);
  await client.connect();
  try {
    return await fn(client.db(dbName));
  } finally {
    await client.close();
  }
}

async function continueTo(page: Page, heading: string) {
  await page.getByRole("button", { name: /save and continue/i }).click();
  await expect(page).toHaveURL(/\/admin\/rooms\/[^/]+\/edit/, { timeout: 20000 });
  await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible({ timeout: 20000 });
}

async function fillEligibleRoom(page: Page, name: string, slug: string, options?: { bathrooms?: number; physicalQty?: number }) {
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="slug"]').fill(slug);
  await page.locator('select[name="roomType"]').selectOption("Double Room");
  await page.locator('textarea[name="description"]').fill(
    "Riverside double room with a king bed, private bathroom, and garden outlook for isolated publication testing."
  );
  await continueTo(page, "Beds & Occupancy");
  await expect(page.getByText(/Last saved/i)).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: /add bedroom/i }).click();
  await expect(page.locator(".room-wizard-bed-row select")).toBeVisible();
  await page.locator(".room-wizard-bed-row select").selectOption("king");
  await continueTo(page, "Bathrooms");
  await page.getByRole("button", { name: /add bathroom/i }).click();
  await expect(page.getByText("Bathroom 1", { exact: true })).toBeVisible();
  if ((options?.bathrooms ?? 1) > 1) {
    await page.getByRole("button", { name: /add bathroom/i }).click();
  }
  await continueTo(page, "Facilities & Amenities");
  await page.getByRole("button", { name: /Free Wi-Fi/i }).click();
  await continueTo(page, "Photos");
  await page.getByTestId("add-e2e-fixture-photo").click();
  await continueTo(page, "Physical Rooms");
  if (options?.physicalQty && options.physicalQty > 0) {
    await page.getByLabel("Planned quantity").fill(String(options.physicalQty));
    await page.getByRole("button", { name: /generate preview/i }).click();
    await expect(page.getByLabel("Generated room 1")).toBeVisible();
    await page.getByRole("button", { name: /confirm|add planned/i }).click();
  }
  await continueTo(page, "Pricing & Policies");
  await page.locator('input[name="pricePerNight"]').fill("95");
  await page.getByRole("button", { name: /save draft/i }).click();
  await expect(page.getByText(/Last saved/i)).toBeVisible({ timeout: 15000 });
}

async function openRoomEditor(page: Page, name: string) {
  const row = page.locator("tr", { hasText: name });
  await row.getByRole("button", { name: "Room actions" }).click();
  await page.getByRole("link", { name: /edit room type/i }).click();
  await expect(page).toHaveURL(/\/admin\/rooms\/[^/]+\/edit/, { timeout: 15000 });
}

async function openReview(page: Page) {
  await page.getByRole("button", { name: /review & publish/i }).click();
  await expect(page.getByText("Publication checklist")).toBeVisible();
}

test.describe("Phase 06C real publication", () => {
  test("scenario A publishes through real APIs and MongoDB", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-chrome", "Desktop publication flow");
    const slug = `phase-06c-live-${Date.now()}`;
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await fillEligibleRoom(page, "Phase 06C Live Room", slug);
    await page.reload();
    await expect(page.getByText(/Last saved/i)).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: /room details/i }).click();
    await expect(page.locator('input[name="name"]')).toHaveValue("Phase 06C Live Room");
    await expect(page.locator('input[name="slug"]')).toHaveValue(slug);
    await openReview(page);
    await expect(page.getByText(/Room identity — Complete/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /publish room/i })).toBeEnabled();
    await shot(page, "01-eligible-room-review.png");
    await page.getByRole("button", { name: /publish room/i }).click();
    await expect(page).toHaveURL(/\/admin\/rooms\/?$/, { timeout: 20000 });
    await shot(page, "03-real-publish-success.png");
    await expect(page.getByRole("table").getByText("Phase 06C Live Room")).toBeVisible();
    await shot(page, "04-published-room-in-admin.png");

    const stored = await withMongo((db) => db.collection("rooms").findOne({ slug }));
    expect(stored?.lifecycleStatus).toBe("published");
    expect(stored?.pricePerNight).toBe(95);
    expect(stored?.isAvailable).toBe(true);

    const publicApi = await page.request.get("/api/rooms");
    expect(publicApi.ok()).toBeTruthy();
    const publicJson = (await publicApi.json()) as { rooms?: Array<{ slug: string }> };
    expect((publicJson.rooms ?? []).some((room) => room.slug === slug)).toBeTruthy();

    await page.goto(`/rooms/${slug}`);
    await expect(page.getByRole("heading", { name: /Phase 06C Live Room/i })).toBeVisible();
    await shot(page, "05-published-room-public-detail.png");
  });

  test("scenario B edits a published room without leaking draft values", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-chrome", "Desktop publication flow");
    const slug = `phase-06c-edit-${Date.now()}`;
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await fillEligibleRoom(page, "Phase 06C Edit Room", slug);
    await openReview(page);
    await page.getByRole("button", { name: /publish room/i }).click();
    await expect(page).toHaveURL(/\/admin\/rooms\/?$/, { timeout: 20000 });

    await openRoomEditor(page, "Phase 06C Edit Room");
    await page.getByRole("button", { name: /room details/i }).click();
    await expect(page.locator('textarea[name="description"]')).toBeVisible({ timeout: 15000 });
    const roomId = page.url().split("/admin/rooms/")[1]?.split("/")[0];
    await page.locator('textarea[name="description"]').fill(
      "Updated unpublished description for isolated draft isolation verification of the published listing."
    );
    await page.getByRole("button", { name: /pricing & policies/i }).click();
    await page.locator('input[name="pricePerNight"]').fill("120");
    await page.getByRole("button", { name: /save draft/i }).click();
    await expect(page.getByText(/Last saved/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: /^save draft$/i })).toBeEnabled();
    await shot(page, "06-published-room-draft-edit.png", { fullPage: false });

    await page.reload();
    await expect(page.locator('input[name="pricePerNight"]')).toHaveValue("120");

    const publicBefore = await page.request.get("/api/rooms");
    const publicBeforeJson = (await publicBefore.json()) as { rooms: Array<{ slug: string; pricePerNight: number; description: string }> };
    const live = publicBeforeJson.rooms.find((room) => room.slug === slug);
    expect(live?.pricePerNight).toBe(95);

    await page.goto(`/admin/rooms/${roomId}/preview`);
    await expect(page.getByText(/Updated unpublished description/i)).toBeVisible();
    await shot(page, "07-guest-preview-unpublished-changes.png");

    await page.goto(`/admin/rooms/${roomId}/edit`);
    await openReview(page);
    await page.getByRole("button", { name: /publish changes/i }).click();
    await expect(page).toHaveURL(/\/admin\/rooms\/?$/, { timeout: 20000 });
    await shot(page, "08-published-changes-success.png");

    const publicAfter = await page.request.get("/api/rooms");
    const publicAfterJson = (await publicAfter.json()) as { rooms: Array<{ slug: string; pricePerNight: number }> };
    expect(publicAfterJson.rooms.find((room) => room.slug === slug)?.pricePerNight).toBe(120);
  });

  test("scenario C shows a visible publication blocker", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-chrome", "Desktop publication flow");
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await fillEligibleRoom(page, "Incomplete Room", `incomplete-${Date.now()}`);
    await page.getByRole("button", { name: /room details/i }).click();
    await page.locator('textarea[name="description"]').fill("short");
    await openReview(page);
    await expect(page.getByText(/Needs attention/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /publish room/i })).toBeDisabled();
    await page.getByText("Publication checklist").scrollIntoViewIfNeeded();
    await shot(page, "02-visible-publication-blocker.png", { fullPage: false });
    await page.getByRole("button", { name: /Description — Needs attention/i }).click();
    await expect(page.getByRole("button", { name: /return to review/i })).toBeVisible();
  });

  test("scenario D blocks multi-unit publication while V2 is disabled", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-chrome", "Desktop publication flow");
    const slug = `phase-06c-multi-${Date.now()}`;
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await fillEligibleRoom(page, "Phase 06C Multi Room", slug, { physicalQty: 3 });
    await openReview(page);
    await expect(page.getByText(/Multi-unit publish requires Inventory V2/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /publish room/i })).toBeDisabled();
    await page.getByText("Publication checklist").scrollIntoViewIfNeeded();
    await shot(page, "09-multi-unit-publication-blocked.png", { fullPage: false });
    const stored = await withMongo((db) => db.collection("rooms").findOne({ slug }));
    expect(stored?.lifecycleStatus).not.toBe("published");
    const units = await withMongo((db) => db.collection("roomUnits").countDocuments({}));
    expect(units).toBe(0);
  });

  test("scenario E reports a stale draft version", async ({ browser }: { browser: Browser }) => {
    test.skip(test.info().project.name !== "desktop-chrome", "Desktop publication flow");
    const slug = `phase-06c-stale-${Date.now()}`;
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    await openIsolatedAdmin(pageA, "/admin/rooms/new");
    await fillEligibleRoom(pageA, "Phase 06C Stale Room", slug);
    const editUrl = pageA.url();
    await openIsolatedAdmin(pageB, new URL(editUrl).pathname);
    await pageA.getByRole("button", { name: /room details/i }).click();
    await pageB.getByRole("button", { name: /room details/i }).click();
    await pageA.locator('input[name="name"]').fill("Phase 06C Stale Room A");
    await pageA.getByRole("button", { name: /save draft/i }).click();
    await expect(pageA.getByText(/Last saved/i)).toBeVisible({ timeout: 15000 });
    await pageB.locator('input[name="name"]').fill("Phase 06C Stale Room B");
    await pageB.getByRole("button", { name: /save draft/i }).click();
    await expect(pageB.getByText(/updated in another session/i)).toBeVisible({ timeout: 15000 });
    await expect(pageB.getByRole("button", { name: /reload latest version/i })).toBeVisible();
    await expect(pageB.locator('input[name="name"]')).toHaveValue("Phase 06C Stale Room B");
    await shot(pageB, "10-stale-version-conflict.png");
    await contextA.close();
    await contextB.close();
  });

  test("scenario F rejects a duplicate slug", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-chrome", "Desktop publication flow");
    const slug = `phase-06c-dup-${Date.now()}`;
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await fillEligibleRoom(page, "Phase 06C Dup One", slug);
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await page.locator('input[name="name"]').fill("Phase 06C Dup Two");
    await page.locator('input[name="slug"]').fill(slug);
    await page.locator('textarea[name="description"]').fill(
      "Second listing attempting to reuse a normalized slug for isolated conflict verification."
    );
    await page.getByRole("button", { name: /save draft/i }).click();
    await expect(page.getByText(/slug is already in use/i)).toBeVisible({ timeout: 15000 });
    const count = await withMongo((db) => db.collection("rooms").countDocuments({ slug }));
    expect(count).toBe(1);
  });

  test("scenario G rolls back a failed publication", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-chrome", "Desktop publication flow");
    const slug = `phase-06c-rollback-${Date.now()}`;
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await fillEligibleRoom(page, "Phase 06C Rollback Room", slug);
    await openReview(page);
    await page.getByRole("button", { name: /publish room/i }).click();
    await expect(page).toHaveURL(/\/admin\/rooms\/?$/, { timeout: 20000 });
    await openRoomEditor(page, "Phase 06C Rollback Room");
    await page.getByRole("button", { name: /room details/i }).click();
    await page.locator('textarea[name="description"]').fill(
      "This unpublished change must roll back after a simulated publication failure."
    );
    fs.writeFileSync(failFlagPath, "1");
    try {
      await openReview(page);
      await page.getByRole("button", { name: /publish changes/i }).click();
      await expect(page.getByText(/simulated publication failure|failed/i)).toBeVisible({ timeout: 15000 });
    } finally {
      fs.rmSync(failFlagPath, { force: true });
    }
    const stored = await withMongo((db) => db.collection("rooms").findOne({ slug }));
    expect(stored?.lifecycleStatus).toBe("published");
    expect(String(stored?.description)).toContain("Riverside double room");
  });

  test("captures remaining functional screenshots from isolated data", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-chrome", "Desktop publication flow");
    test.setTimeout(180_000);
    const slug = `deluxe-double-${Date.now()}`;
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await fillEligibleRoom(page, "Deluxe Double Room", slug, { bathrooms: 2 });
    await page.getByRole("button", { name: /beds & occupancy/i }).click();
    await page.getByLabel(/one double bed or two single beds/i).check();
    await page.getByText("Alternative sleeping arrangement").scrollIntoViewIfNeeded();
    await shot(page, "11-alternative-bed-configuration.png", { fullPage: false });
    await page.getByRole("button", { name: /bathrooms/i }).click();
    await expect(page.getByText("Bathroom 2")).toBeVisible();
    await page.getByText("Bathroom 2").scrollIntoViewIfNeeded();
    await shot(page, "12-two-bathroom-configuration.png", { fullPage: false });
    await page.getByRole("button", { name: /physical rooms/i }).click();
    await page.getByLabel("Planned quantity").fill("3");
    await page.getByRole("button", { name: /generate preview/i }).click();
    await expect(page.getByLabel("Generated room 1")).toHaveValue("A01");
    await expect(page.getByLabel("Generated room 3")).toHaveValue("A03");
    await page.getByLabel("Generated room 1").scrollIntoViewIfNeeded();
    await shot(page, "13-generated-physical-room-preview.png", { fullPage: false });
    await page.getByRole("button", { name: /save draft/i }).click();
    await expect(page.getByText(/Last saved/i)).toBeVisible({ timeout: 15000 });
    await openReview(page);
    await page.getByRole("button", { name: /publish room/i }).click();
    await expect(page).toHaveURL(/\/admin\/rooms\/?$/, { timeout: 20000 });

    const roomsRes = await page.request.get("/api/admin/rooms");
    const roomsJson = (await roomsRes.json()) as { rooms: Array<{ id: string; slug: string }> };
    const roomId = roomsJson.rooms.find((room) => room.slug === slug)?.id;
    expect(roomId).toBeTruthy();

    const createUnit = async (roomNumber: string, operationalStatus: string, floor: string) => {
      const response = await page.request.post("/api/admin/room-units", {
        data: { roomTypeId: roomId, roomNumber, operationalStatus, floor, internalName: `${roomNumber} internal` },
      });
      expect(response.ok(), await response.text()).toBeTruthy();
      return (await response.json()) as { unit: { id: string } };
    };
    await createUnit("A01", "in_service", "1");
    await createUnit("A02", "out_of_service", "1");
    const archived = await createUnit("A03", "in_service", "2");
    const archiveRes = await page.request.post(`/api/admin/room-units/${archived.unit.id}/archive`);
    expect(archiveRes.ok(), await archiveRes.text()).toBeTruthy();

    await page.goto("/admin/rooms");
    await expect(page.getByRole("table").getByText("Deluxe Double Room")).toBeVisible();
    await expect(page.getByText(/2 configured/i)).toBeVisible();
    await shot(page, "14-consistent-room-type-counts.png");

    await page.goto("/admin/rooms/units");
    await expect(page.getByRole("table").getByRole("cell", { name: "A01", exact: true })).toBeVisible();
    await expect(page.getByText("Configured non-archived")).toBeVisible();
    await shot(page, "15-physical-room-management.png");

    await page.goto("/admin/rooms/villa");
    await page.getByRole("button", { name: /select all eligible rooms/i }).click();
    await shot(page, "16-entire-villa-configuration.png");
    await expect(page.getByText(/not in service/i).first()).toBeVisible();
    await page.getByRole("heading", { name: "Configuration warnings" }).scrollIntoViewIfNeeded();
    await page.screenshot({
      path: path.join(screenshotDir, "17-entire-villa-inventory-warning.png"),
      fullPage: false,
      animations: "disabled",
    });

    await page.goto("/admin/rooms/mapping");
    await page.locator("tr", { hasText: "Deluxe Double Room" }).getByRole("button", { name: /review mapping/i }).click();
    await page.locator("label", { hasText: /^A01/ }).locator("input").check();
    await page.getByRole("button", { name: /save proposed mapping/i }).click();
    await expect(page.getByText(/Proposed mapping saved/i)).toBeVisible({ timeout: 15000 });
    await shot(page, "18-inventory-mapping-proposal.png");
    await page.getByRole("button", { name: /approve eligible mapping/i }).click();
    await expect(page.getByText(/Mapping approved/i)).toBeVisible({ timeout: 15000 });
    await shot(page, "20-isolated-mapping-approval.png");

    const unitsRes = await page.request.get("/api/admin/room-units");
    const unitsJson = (await unitsRes.json()) as { units: Array<{ id: string; roomNumber: string }> };
    const a01 = unitsJson.units.find((unit) => unit.roomNumber === "A01");
    const otherSlug = `other-map-${Date.now()}`;
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await fillEligibleRoom(page, "Other Mapping Room", otherSlug);
    await openReview(page);
    await page.getByRole("button", { name: /publish room/i }).click();
    await expect(page).toHaveURL(/\/admin\/rooms\/?$/, { timeout: 20000 });
    expect(a01?.id).toBeTruthy();
    await withMongo(async (db) => {
      await db.collection("rooms").updateOne(
        { slug: otherSlug },
        {
          $set: {
            inventoryMapping: {
              proposedUnitIds: [new ObjectId(a01!.id)],
              approvalStatus: "draft",
              mappingVersion: 1,
              updatedAt: new Date(),
            },
          },
        }
      );
    });
    await page.goto("/admin/rooms/mapping");
    await page.locator("tr", { hasText: "Other Mapping Room" }).getByRole("button", { name: /review mapping/i }).click();
    await expect(page.getByText(/This proposal has \d+ conflict/i)).toBeVisible();
    await expect(page.getByText(/also proposed for/i)).toBeVisible();
    await shot(page, "19-mapping-conflict-details.png");

    await page.goto("/admin/rooms/readiness");
    await expect(page.getByText("Physical room configuration")).toBeVisible();
    await expect(page.getByText("Production cutover state")).toBeVisible();
    await shot(page, "21-complete-inventory-readiness.png");
  });

  test("captures mobile wizard states", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile-chrome", "Mobile wizard flow");
    await openIsolatedAdmin(page, "/admin/rooms/new");
    await page.locator('input[name="name"]').fill("Mobile Publication Room");
    await page.locator('input[name="slug"]').fill(`mobile-pub-${Date.now()}`);
    await page.locator('textarea[name="description"]').fill(
      "Mobile riverside room used to verify compact wizard controls and persisted draft values."
    );
    await expect(page.getByRole("button", { name: /save draft/i })).toBeVisible();
    await page.locator('input[name="name"]').scrollIntoViewIfNeeded();
    await shot(page, "22-mobile-wizard-populated.png", { fullPage: false });
    await continueTo(page, "Beds & Occupancy");
    await page.getByRole("button", { name: /add bedroom/i }).click();
    await expect(page.locator(".room-wizard-bed-row select")).toBeVisible();
    await page.locator(".room-wizard-bed-row select").selectOption("king");
    await continueTo(page, "Bathrooms");
    await page.getByRole("button", { name: /add bathroom/i }).click();
    await continueTo(page, "Facilities & Amenities");
    await page.getByRole("button", { name: /Free Wi-Fi/i }).click();
    await continueTo(page, "Photos");
    await page.getByTestId("add-e2e-fixture-photo").click();
    await shot(page, "23-mobile-photo-gallery-populated.png", { fullPage: false });
    await continueTo(page, "Physical Rooms");
    await continueTo(page, "Pricing & Policies");
    await page.locator('input[name="pricePerNight"]').fill("95");
    await continueTo(page, "Review & Publish");
    await expect(page.getByText("Publication checklist")).toBeVisible();
    await expect(page.getByRole("button", { name: /publish room/i })).toBeEnabled();
    await shot(page, "24-mobile-review-populated.png", { fullPage: false });
  });
});
