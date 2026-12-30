#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outZip = path.join(root, "docs/riverwood-upgrade/RIVERWOOD_PHASE_06B_VERIFIED.zip");

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function indexMarkdown(phase, files, relDir) {
  const lines = [`# Screenshot index — ${phase}`, "", "| File | SHA-256 | Dimensions |", "| --- | --- | --- |"];
  for (const file of files) {
    const full = path.join(root, relDir, file);
    const buf = fs.readFileSync(full);
    const hash = crypto.createHash("sha256").update(buf).digest("hex");
    // PNG IHDR width/height at bytes 16-24
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    lines.push(`| ${file} | \`${hash}\` | ${w}×${h} |`);
  }
  return lines.join("\n");
}

const phase05Files = fs
  .readdirSync(path.join(root, "docs/riverwood-upgrade/phase-05/screenshots"))
  .filter((f) => f.endsWith(".png"))
  .sort();
const phase06Files = fs
  .readdirSync(path.join(root, "docs/riverwood-upgrade/phase-06/screenshots"))
  .filter((f) => f.endsWith(".png"))
  .sort();

fs.writeFileSync(
  path.join(root, "docs/riverwood-upgrade/phase-06b/SCREENSHOT_INDEX_PHASE05.md"),
  indexMarkdown("Phase 05", phase05Files, "docs/riverwood-upgrade/phase-05/screenshots")
);
fs.writeFileSync(
  path.join(root, "docs/riverwood-upgrade/phase-06b/SCREENSHOT_INDEX_PHASE06.md"),
  indexMarkdown("Phase 06", phase06Files, "docs/riverwood-upgrade/phase-06/screenshots")
);

const stage = path.join(root, ".tmp-phase-06b-zip");
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(path.join(stage, "phase-05"), { recursive: true });
fs.mkdirSync(path.join(stage, "phase-06"), { recursive: true });
for (const f of phase05Files) {
  fs.copyFileSync(path.join(root, "docs/riverwood-upgrade/phase-05/screenshots", f), path.join(stage, "phase-05", f));
}
for (const f of phase06Files) {
  fs.copyFileSync(path.join(root, "docs/riverwood-upgrade/phase-06/screenshots", f), path.join(stage, "phase-06", f));
}
for (const doc of [
  "PHASE_06B_COMPLETION_REPORT.md",
  "SCREENSHOT_INDEX_PHASE05.md",
  "SCREENSHOT_INDEX_PHASE06.md",
  "TEST_RESULTS.md",
]) {
  fs.copyFileSync(path.join(root, "docs/riverwood-upgrade/phase-06b", doc), path.join(stage, doc));
}

fs.rmSync(outZip, { force: true });
execSync(`cd "${stage}" && zip -r "${outZip}" phase-05 phase-06 *.md`, { stdio: "inherit" });
fs.rmSync(stage, { recursive: true, force: true });

const verify = execSync(`node "${path.join(root, "scripts/verify-phase-screenshots.mjs")}"`, { encoding: "utf8" });
console.log("ZIP:", outZip);
console.log(verify);