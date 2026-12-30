#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const phaseDir = path.join(root, "docs/riverwood-upgrade/phase-15");
const outZip = path.join(root, "docs/riverwood-upgrade/RIVERWOOD_PHASE_15_QA_RELEASE_READINESS.zip");

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

if (fs.existsSync(outZip)) fs.rmSync(outZip);

execSync(`zip -r -X "${outZip}" phase-15`, {
  cwd: path.join(root, "docs/riverwood-upgrade"),
  stdio: "inherit",
});

const listing = execSync(`unzip -l "${outZip}"`, { encoding: "utf8" });
const pngCount = (listing.match(/\.png/g) || []).length;
const mdCount = (listing.match(/\.md/g) || []).length;
execSync(`unzip -t "${outZip}"`, { stdio: "inherit" });

const screenshots = fs.readdirSync(path.join(phaseDir, "screenshots")).filter((file) => file.endsWith(".png"));
if (pngCount !== screenshots.length) {
  throw new Error(`ZIP screenshot count ${pngCount} does not match ${screenshots.length} files on disk.`);
}

const manifest = {
  zip: "docs/riverwood-upgrade/RIVERWOOD_PHASE_15_QA_RELEASE_READINESS.zip",
  sha256: sha256(outZip),
  bytes: fs.statSync(outZip).size,
  markdownFiles: mdCount,
  screenshots: pngCount,
  verified: true,
};
fs.writeFileSync(path.join(phaseDir, "ZIP_MANIFEST.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify(manifest, null, 2));
