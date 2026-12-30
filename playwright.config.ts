import { defineConfig, devices } from "@playwright/test";

const port = process.env.PLAYWRIGHT_PORT || "3015";
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://localhost:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  testIgnore: ["**/phase-06c-real-publication.spec.ts", "**/phase-07a-real-rate-plans.spec.ts", "**/phase-07b-real-dynamic-pricing.spec.ts", "**/phase-08-real-calendar.spec.ts", "**/phase-09-real-reservations.spec.ts", "**/phase-10-real-manual-booking.spec.ts", "**/phase-11-real-reservation-calendar.spec.ts", "**/phase-12-real-booking-settings.spec.ts", "**/phase-13-real-public-booking.spec.ts", "**/phase-14-real-payments.spec.ts", "**/phase-15-qa.spec.ts", "**/phase-15b-qa.spec.ts"],
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 60_000,
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop-chrome",
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
      },
    },
    {
      name: "mobile-chrome",
      use: {
        ...devices["Pixel 5"],
        ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
      },
    },
  ],
  ...(process.env.PLAYWRIGHT_SKIP_WEBSERVER
    ? {}
    : {
        webServer: {
          command: "node scripts/start-isolated-mocked-e2e-server.mjs",
          url: baseURL,
          reuseExistingServer: false,
          timeout: 300_000,
          env: {
            ...process.env,
            PLAYWRIGHT_PORT: port,
            NEXT_PUBLIC_E2E_MEDIA_FIXTURES: "1",
            RIVERWOOD_REQUIRE_ISOLATED_DB: "1",
            NOTIFICATION_PROVIDER: "fake",
          },
        },
      }),
});