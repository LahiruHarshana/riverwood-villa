#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const PHASE05 = [
  "01-room-types-updated.png",
  "02-physical-rooms-desktop.png",
  "03-physical-rooms-mobile.png",
  "04-add-physical-room.png",
  "05-edit-physical-room.png",
  "06-bulk-create.png",
  "07-bulk-preview.png",
  "08-duplicate-room-validation.png",
  "09-physical-room-detail.png",
  "10-room-status-change.png",
  "11-archive-confirmation.png",
  "12-archive-conflict.png",
  "13-entire-villa-desktop.png",
  "14-entire-villa-selection.png",
  "15-entire-villa-validation.png",
  "16-entire-villa-mobile.png",
  "17-inventory-mapping.png",
  "18-mapping-conflicts.png",
  "19-inventory-readiness.png",
  "20-wizard-physical-room-integration.png",
  "21-physical-rooms-empty.png",
  "22-physical-rooms-tablet.png",
];

const PHASE06 = [
  "01-room-details-populated.png",
  "02-bedroom-configuration.png",
  "03-multiple-bed-types.png",
  "04-alternative-bed-arrangement.png",
  "05-bathroom-configuration.png",
  "06-multiple-bathrooms.png",
  "07-amenities-categories.png",
  "08-amenities-selected.png",
  "09-amenities-search.png",
  "10-custom-amenity.png",
  "11-amenities-management.png",
  "12-photo-gallery-populated.png",
  "13-photo-upload-progress.png",
  "14-cover-photo-selected.png",
  "15-photo-categories.png",
  "16-photo-reorder.png",
  "17-fullscreen-photo-preview.png",
  "18-physical-room-generation.png",
  "19-physical-room-preview.png",
  "20-pricing-populated.png",
  "21-review-complete.png",
  "22-review-validation.png",
  "23-guest-preview-desktop.png",
  "24-guest-preview-mobile.png",
  "25-edit-published-room.png",
  "26-draft-restored.png",
  "27-publish-success.png",
  "28-multi-unit-publish-blocked.png",
  "29-mobile-room-details.png",
  "30-mobile-bedroom-configuration.png",
  "31-mobile-bathroom.png",
  "32-mobile-amenities.png",
  "33-mobile-photo-gallery.png",
  "34-mobile-physical-rooms.png",
  "35-mobile-pricing.png",
  "36-mobile-review.png",
  "37-tablet-wizard.png",
  "38-stale-version-conflict.png",
];

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function audit(phase, files, dir) {
  const hashes = new Map();
  const missing = [];
  const duplicates = [];
  for (const name of files) {
    const full = path.join(dir, name);
    if (!fs.existsSync(full)) {
      missing.push(name);
      continue;
    }
    const hash = sha256File(full);
    const prior = hashes.get(hash);
    if (prior) duplicates.push({ name, sameAs: prior });
    else hashes.set(hash, name);
  }
  return { missing, duplicates, present: files.length - missing.length };
}

const p5Dir = path.join(root, "docs/riverwood-upgrade/phase-05/screenshots");
const p6Dir = path.join(root, "docs/riverwood-upgrade/phase-06/screenshots");

const p5 = audit("phase-05", PHASE05, p5Dir);
const p6 = audit("phase-06", PHASE06, p6Dir);

console.log(JSON.stringify({ phase05: p5, phase06: p6, totalRequired: 60, totalPresent: p5.present + p6.present }, null, 2));
process.exit(p5.missing.length + p6.missing.length > 0 ? 2 : p6.duplicates.length + p5.duplicates.length > 0 ? 3 : 0);