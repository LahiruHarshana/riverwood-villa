import { test as base } from "@playwright/test";
import { installAdminApiMocks, prepareMockedAdminPage, type AdminMockOptions } from "./admin-mocks";

type AdminFixtures = {
  adminMocks: AdminMockOptions;
  openAdmin: (path?: string) => Promise<void>;
};

export const test = base.extend<AdminFixtures>({
  adminMocks: [{}, { option: true }],
  openAdmin: async ({ page, adminMocks, baseURL }, provideOpenAdmin) => {
    const runtimeErrors: string[] = [];
    page.on("pageerror", (err) => runtimeErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") runtimeErrors.push(msg.text());
    });
    await installAdminApiMocks(page, adminMocks);
    await page.goto(`${baseURL}/admin/login`);
    await page.context().addCookies([
      {
        name: "__session",
        value: "playwright-ui-fixture-session",
        url: baseURL!,
        httpOnly: true,
        sameSite: "Strict",
      },
    ]);

    await provideOpenAdmin(async (path = "/admin") => {
      await page.goto(`${baseURL}${path}`);
      const critical = runtimeErrors.filter(
        (e) =>
          !e.includes("favicon") &&
          !e.includes("404 (Not Found)") &&
          !e.includes("Failed to load resource")
      );
      if (critical.some((e) => /Cannot read properties|Unhandled Runtime Error/i.test(e))) {
        throw new Error(`Unexpected browser errors on ${path}: ${critical.join(" | ")}`);
      }
    });
  },
});

export { expect } from "@playwright/test";
export { prepareMockedAdminPage };