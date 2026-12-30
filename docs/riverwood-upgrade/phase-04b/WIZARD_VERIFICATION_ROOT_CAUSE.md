# Wizard screenshot failure — root cause

## Symptom

Phase 04A capture `02-wizard-beds.png` through `08-wizard-review.png` were byte-identical to each other (SHA-256 `9a65509a…`). Each image still showed **Step 01 of 08 — Room Details** with validation errors (“Public room name is required”, “Invalid slug”, “Not saved yet”).

## Root causes (multiple)

1. **Playwright workflow** (`tests/e2e/phase-04a-visual-capture.spec.ts`): the loop clicked **Save and Continue** without filling required step‑1 fields. `RoomWizard.handleContinue` calls `validateStep(1)` first; validation failed, so `wizardStep` never advanced.
2. **Mock API fidelity** (`tests/e2e/fixtures/admin-mocks.ts`): wizard `POST`/`PATCH` responses always returned `wizardStep: 1`, so even a passing client save would not persist step progression in fixtures.
3. **False positive reporting**: screenshots were taken immediately after the button click (150ms timeout) with **no assertions** on step heading, step number, or per-step UI. Identical hashes were not treated as a failure.

## Fixes

- Stateful wizard draft store in Playwright mocks (preserves payload, `wizardStep`, `version`).
- New `tests/e2e/phase-04b-wizard.spec.ts`: fills valid data per step, waits for wizard API success, asserts step chrome and unique content, enforces **unique SHA-256** per screenshot.
- Deprecated the broken wizard loop in the 04A capture spec (skipped with pointer to 04B).

## Evidence

After fix: 8 screenshots under `docs/riverwood-upgrade/phase-04b/screenshots/` with **zero duplicate hashes**; Playwright `phase-04b-wizard.spec.ts` passes on `desktop-chrome`.