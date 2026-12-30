# Production fixture isolation

The development fixture control **Add test photo** is compiled out of production builds.

## Gates

- `RoomWizard` enables fixture media only when `NODE_ENV !== "production"` and `NEXT_PUBLIC_E2E_MEDIA_FIXTURES === "1"`.
- `RoomPhotoManager` also requires `NODE_ENV !== "production"` before rendering the control.
- Isolated test authentication is refused in production even if test flags are present.

A public environment flag alone is not treated as sufficient. The production smoke test also inspects the built static bundle.

## Verification

Command: `npm run test:production-media-isolation`

Results:

- Production bundle scan: PASS, 51 static files, no `Add test photo` or `add-e2e-fixture-photo`
- Production server started with `NEXT_PUBLIC_E2E_MEDIA_FIXTURES=1` and isolated-auth flags
- Unauthenticated `/admin/rooms/new` redirected to login
- Login HTML did not contain the test photo control
- Screenshot `25-production-build-media-controls.png` shows that login page

Authenticated production photo-manager UI was not opened. Real Firebase login was not used. Real Cloudinary credentials were not changed. No production assets were uploaded or deleted.
