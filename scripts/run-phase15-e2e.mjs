#!/usr/bin/env node
import { spawnSync } from "node:child_process";

const configs = ["A", "B", "C", "D"];
let failed = false;

for (const config of configs) {
  const result = spawnSync(
    "npx",
    ["playwright", "test", "-c", "playwright.phase15.config.ts"],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        PHASE15_CONFIG: config,
        PLAYWRIGHT_CHANNEL: process.env.PLAYWRIGHT_CHANNEL || "chrome",
      },
    }
  );
  if (result.status !== 0) failed = true;
}

process.exit(failed ? 1 : 0);
