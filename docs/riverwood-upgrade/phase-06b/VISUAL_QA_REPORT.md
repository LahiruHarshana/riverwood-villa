# Visual QA report (Phase 06B)

## Method

- Playwright capture specs with pre-shot assertions (headings, conflict rows, disabled bulk confirm, image `naturalWidth`, empty physical room count).
- Stateful `admin-api-store.ts` contracts aligned with serializers (`approvalStatus`, `{ unit }`, `{ amenities }`, readiness `summary`).
- `node scripts/verify-phase-screenshots.mjs` + `scripts/package-phase-06b-zip.mjs` for SHA-256 manifests and ZIP assembly.

## Evidence package

- **ZIP:** `docs/riverwood-upgrade/RIVERWOOD_PHASE_06B_VERIFIED.zip` (60 PNG + indexes + reports).
- **Defects corrected:** See `DEFECT_REGISTER.md`.

## Limitations

- Admin UI flows use **browser API mocks**, not live MongoDB/Firebase/Cloudinary.
- `27-publish-success.png` documents mock publish + room-types list, not in-wizard publish button completion (checklist gating still blocks full UI publish without additional required fields).
- Public marketing pages may log non-blocking React key warnings during smoke tests.