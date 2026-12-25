# ADR-0002: OAuth 2.0 + PKCE, RBAC, Tambon Scoping, PDPA Masking & `ANYONE_ANONYMOUS` Rationale

- **Status:** Amended by [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md) (OAuth 2.0 + PKCE, RBAC, Tambon Scoping & PDPA Masking preserved 100%; GAS `ANYONE_ANONYMOUS` / `CacheService` / `USERS` Sheet replaced by Single Worker + `HttpOnly` Cookie + D1). Section 5 (name masking for unit roles) superseded by [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md)
- **Date:** 2026-12-14
- **Scope:** Security, Authentication, Authorization, Privacy (PDPA)

---

## Context

The application serves health volunteer (`อสม.`) and elderly screening data containing personally identifiable information (citizen names, birth years, screening outcomes, and responsible volunteer names) across สสอ.สอง and its subdistrict health units (`รพ.สต.`, `สสช.`). Under Thailand's Personal Data Protection Act (PDPA), staff must only access records for their assigned subdistrict (`ตำบล`), and non-administrators must not receive unmasked personal names.

Because the React SPA is hosted on Cloudflare Pages (`https://3doctor-dashboard.pages.dev`) while the JSON API runs on Google Apps Script (`appsscript.json`), two platform constraints shape authentication:

1. **Apps Script web app access level:** If `webapp.access` is restricted to `ANYONE` (signed-in Google users) or domain-only, cross-origin `fetch()` calls from `https://3doctor-dashboard.pages.dev` fail because GAS redirects unauthenticated XHR requests to an HTML Google login page without CORS headers, and multi-Gmail browsers hit Google's `/u/N/` session mismatch errors.
2. **GIS credential caching:** Google Identity Services (GIS) One Tap / button previously returned sticky cached ID tokens that triggered persistent `token expired` errors even after `revoke()`.

## Decision

Deploy the Apps Script web app with **`executeAs: "USER_DEPLOYING"`** and **`access: "ANYONE_ANONYMOUS"`** (`appsscript.json`), and enforce **all authentication, authorization, row-level scoping, and PDPA privacy controls explicitly at the application layer** in `src/Entry.gs`, `src/UserAuth.gs`, `src/ClientApi.gs`, `src/SyncApi.gs`, and `src/Utils.gs`:

### 1. Why `ANYONE_ANONYMOUS` Is Required — and Its Compensating Controls
`ANYONE_ANONYMOUS` allows the Cloudflare Pages SPA to invoke public bootstrap actions (`ping`, `startOAuth`, `exchangeCode`, API info response) over cross-origin HTTPS without triggering non-CORS Google login redirects. **Every sensitive action is fail-closed** behind `requireAuth(sessionToken, minRole)`:
- Only `ping`, `startOAuth`, `exchangeCode`, `logout`, legacy `verifyGoogleToken`, and the default metadata response run without an active session token.
- All dashboard data endpoints (`getNcdsJson`, `getCarbJson`, `getElderlyJson`, `getElderlyScreened`, `getTambons`) require at least `ROLES.STAFF`.
- All sync endpoints (`getSyncStatus`, `runFetch`) require `ROLES.SUPER_ADMIN`.
- Requests missing a valid cached session token immediately return `{ error: 'unauthorized' }` (or `{ authorized: false }` for `getMe`), causing `frontend/src/lib/api.ts` to clear `sessionStorage`, clear TanStack Query cache, and navigate to `/login`.

### 2. Google OAuth 2.0 Authorization Code + PKCE (S256) + CSRF State
- `getOAuthUrl()` generates a random CSRF `state` (`Utilities.getUuid()`) and a 256-bit PKCE `code_verifier` (2 UUIDs → 32 bytes → 43 base64url chars per RFC 7636 §4.1), stores both in `CacheService` with a 5-minute TTL (`OAUTH_STATE_TTL_SEC = 300`), and returns a Google OAuth URL requesting minimal scopes (`openid email`) with `code_challenge_method=S256`, `prompt=select_account`, and `access_type=online`.
- Google redirects to `https://3doctor-dashboard.pages.dev/auth/callback?code=...&state=...`.
- `AuthCallbackPage` POSTs `{ action: 'exchangeCode', code, state }` to GAS. `exchangeOAuthCode()` enforces one-shot `verifyOAuthState()` + `consumePkceVerifier()`, exchanges the code using confidential `OAUTH_CLIENT_SECRET` stored exclusively in `ScriptProperties`, resolves the user's normalized email via `userinfo`, verifies `USERS` sheet presence and `active === true`, issues a random UUID session token stored in `CacheService` (`sess_<token>`, **1-hour rolling TTL**, `SESSION_TTL_SEC = 3600`), and records `LOGIN_SUCCESS` or `LOGIN_DENIED` in `AUDIT_LOG`.
- Frontend stores only the opaque session UUID in `sessionStorage` (`3doctor_session`) — never raw Google access/ID tokens or `OAUTH_CLIENT_SECRET`.

### 3. Three-Tier RBAC (`ROLES` / `ROLE_RANK`)
- `SUPER_ADMIN` (rank `3`): sees all subdistricts, unmasked names, exclusive access to Sync Console (`getSyncStatus`, `runFetch`).
- `UNIT_ADMIN` (rank `2`): sees only assigned `tambon`(s), server-side PDPA name masking.
- `STAFF` (rank `1`): same runtime scope and masking as `UNIT_ADMIN`, preserved as a separate role tier for audit granularity and future permission refinement.

### 4. Tambon Scoping (Fail-Closed Row-Level Isolation)
- Replaced legacy v5.3–v5.4 `unit_code` injection (`filterByUnits` / `injectUnit`) in v5.5+ with direct **Tambon Scoping**:
  - `computeUserScope(user)` returns `[]` for `SUPER_ADMIN`, splits comma-separated `user.tambon` for `UNIT_ADMIN`/`STAFF`, and returns sentinel `['__NO_TAMBON__']` when a user is null or lacks a configured `tambon` (fail-closed: zero rows matched).
  - `filterByTambon(rows, headers, visibleTambons)` filters sheet rows against the native `ตำบล` column before aggregation or serialization.

### 5. Server-Side PDPA Masking & Role-Isolated Caching
- Whenever `user.role !== ROLES.SUPER_ADMIN`, `ClientApi.gs` masks values server-side via `maskName()` (`src/Utils.gs`) before JSON serialization, targeting the exact column whitelist `['ชื่อ-นามสกุล', 'ชื่อ', 'ผู้คัดกรอง', 'อสม.รับผิดชอบ']` (`คำนำหน้า` stays unmasked for readability).
- `CacheService` keys in `ClientApi.gs` (`getElderlyJson`, `getElderlyScreened`, `getTambons`) include `CACHE_VER`, `hashScope(scope)`, and `user.role`, eliminating cross-role cache leaks (e.g., preventing unmasked `SUPER_ADMIN` responses from being served to non-admins).
- `maskPII()` (`src/Utils.gs`) redacts 13-digit Thai national IDs, Thai phone numbers, and personal name/PID JSON fields from diagnostic logs.

## Alternatives Considered

- **Option A — Restrict GAS `webapp.access` to `ANYONE` (Google-authenticated):** Rejected because Cloudflare-hosted cross-origin `fetch()` breaks on Google login redirects and multi-account sessions.
- **Option B — Client-side GIS ID tokens (`verifyGoogleToken`):** Superseded as the primary login flow because GIS cached expired credentials persistently (`verifyGoogleToken` remains in `UserAuth.gs` for backward compatibility only).
- **Option C — Client-side PDPA masking or `unit_code` injection:** Rejected because client-side masking still exposes raw PII in network responses, and `unit_code` injection required fragile lookup maps across exports (`UNKNOWN` fallbacks).

## Consequences

### Positive
- Strong defense-in-depth despite `ANYONE_ANONYMOUS`: CSRF state + PKCE S256 + confidential client secret + `USERS` allowlist + 1-hour rolling server session + fail-closed `['__NO_TAMBON__']` scoping + server-side PDPA masking.
- Non-admin browsers never receive unmasked personal names over the wire.
- Auditability of authentication and sync operations via `AUDIT_LOG`.

### Negative / Trade-offs
- Disabling a user (`active=false` in `USERS`) takes effect at next login or when their rolling 1-hour session expires (`getSessionUser` reads `CacheService` without re-reading `USERS` on every API call).
- While the Google Cloud OAuth consent screen remains in Testing mode, up to 100 test users must be registered in Google Cloud Console in addition to `USERS`.
- `getSessionToken()` supports legacy `?token=` URL handoff (immediately stripped via `history.replaceState`), though the active flow uses `/auth/callback` + `POST exchangeCode`.

### Invariants & Guardrails
- **Never** bypass `requireAuth`, weaken `['__NO_TAMBON__']` fail-closed scoping, remove `user.role` from `CacheService` keys, move `maskName()` to client-only code, or expose `OAUTH_CLIENT_SECRET`, `LOGIN_PID`, or `LOGIN_PASSWORD` outside `ScriptProperties`.
- `runFetch` and `getSyncStatus` must remain strictly `ROLES.SUPER_ADMIN`.

## References

- [appsscript.json](../../appsscript.json), [src/Config.gs](../../src/Config.gs), [src/Entry.gs](../../src/Entry.gs), [src/UserAuth.gs](../../src/UserAuth.gs), [src/ClientApi.gs](../../src/ClientApi.gs), [src/SyncApi.gs](../../src/SyncApi.gs), [src/Utils.gs](../../src/Utils.gs)
- [frontend/src/lib/auth.ts](../../frontend/src/lib/auth.ts), [frontend/src/lib/api.ts](../../frontend/src/lib/api.ts), [frontend/src/pages/auth-callback-page.tsx](../../frontend/src/pages/auth-callback-page.tsx)
- [GLOSSARY.md](../../GLOSSARY.md), [AGENTS.md](../../AGENTS.md)
