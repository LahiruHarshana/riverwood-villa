#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const staticDir = path.join(root, ".next", "static");
const screenshotDir = path.join(root, "docs/riverwood-upgrade/phase-06c/screenshots");

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (/\.(js|css|html)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const files = walk(staticDir);
const hits = [];
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  if (text.includes("Add test photo") || text.includes("add-e2e-fixture-photo")) {
    hits.push(path.relative(root, file));
  }
}

const report = {
  checkedFiles: files.length,
  fixtureControlHits: hits,
  productionIsolation: hits.length === 0 ? "PASS" : "FAIL",
};

fs.mkdirSync(screenshotDir, { recursive: true });
fs.writeFileSync(path.join(screenshotDir, "production-media-isolation.json"), JSON.stringify(report, null, 2));

if (hits.length) {
  console.error("Production bundle still contains the test photo control:");
  console.error(hits.join("\n"));
  process.exit(1);
}

console.log(`Production media fixture isolation passed. Checked ${files.length} static files.`);

const port = process.env.PLAYWRIGHT_PRODUCTION_PORT || "3020";
const child = spawn("npx", ["next", "start", "--port", port], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "production",
    NEXT_PUBLIC_E2E_MEDIA_FIXTURES: "1",
    RIVERWOOD_ISOLATED_TEST_AUTH: "1",
    RIVERWOOD_ISOLATED_TEST_AUTH_SECRET: "production-smoke-must-not-authenticate",
    MONGODB_URI: "mongodb://127.0.0.1:1/riverwood_test_production_smoke",
    MONGODB_DB_NAME: "riverwood_test_production_smoke",
  },
});

const deadline = Date.now() + 45000;
let ready = false;
while (Date.now() < deadline) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/admin/rooms/new`, { redirect: "manual" });
    if (response.status === 307 || response.status === 302 || response.status === 200) {
      const location = response.headers.get("location") || "";
      if (response.status === 200 && (await response.text()).includes("Add test photo")) {
        child.kill("SIGTERM");
        throw new Error("Production admin response exposed Add test photo.");
      }
      if (location.includes("/admin/login") || response.status === 200) {
        ready = true;
        break;
      }
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("Add test photo")) throw error;
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}

if (!ready) {
  child.kill("SIGTERM");
  console.error("Production server smoke did not become ready.");
  process.exit(1);
}

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`http://127.0.0.1:${port}/admin/rooms/new`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1000);
const html = await page.content();
if (html.includes("Add test photo") || html.includes("add-e2e-fixture-photo")) {
  await browser.close();
  child.kill("SIGTERM");
  throw new Error("Production admin page exposed the test photo control.");
}
await page.screenshot({
  path: path.join(screenshotDir, "25-production-build-media-controls.png"),
  fullPage: false,
});
await browser.close();
child.kill("SIGTERM");
console.log("Production server refused unauthenticated room wizard access.");
