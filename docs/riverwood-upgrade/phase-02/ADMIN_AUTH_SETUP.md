# Admin Authorization Setup

## Token type

`__session` cookie stores a **Firebase ID token** (see `app/api/auth/session/route.ts`).  
Verification uses `getAuth().verifyIdToken(token, true)` (checks revocation).

## Authorization rule

Valid Firebase login is **not** enough. Require:

1. Custom claim `admin: true` **or** `role: "admin"`, **or**
2. UID listed in `ADMIN_UID_ALLOWLIST` (comma-separated)

Implemented in `lib/auth/require-admin.ts` and wired into all `app/api/admin/*` routes via `requireAdminOrResponse()`.

## Bootstrap (placeholders)

1. Create Firebase Auth user in console.  
2. Set custom claim via Admin SDK offline script (do not auto-grant first user):

```js
// Offline / ops only — do not commit secrets
await admin.auth().setCustomUserClaims(UID, { admin: true });
```

3. Or set `ADMIN_UID_ALLOWLIST=uid1,uid2` in server env.  
4. User must refresh ID token after claim change.

## Production blocker

Deploying privileged APIs without verified admin claim/allowlist configuration will reject all admin API calls with 403.