# ADR-0001: Decoupled React/Cloudflare Pages Frontend and GAS/Google Sheets Backend

- **Status:** Superseded by [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md) (GAS `@160` retained only for parallel rollback during v6.0.0 cutover)
- **Date:** 2026-12-14
- **Scope:** Frontend (`frontend/`), Backend (`src/*.gs`), Deployment Architecture

---

## Context

`9GotStory/3doctor-dashboard` delivers NCDs, CARB, and Elderly screening analytics plus a `SUPER_ADMIN` Sync Console for สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง, จังหวัดแพร่) with zero commercial infrastructure budget.

In earlier v4.x releases, the UI was served directly from Google Apps Script `HtmlService` (`index.html`, now archived at [docs/archive/legacy-index.html](../archive/legacy-index.html)). Serving the frontend inside Google Apps Script introduced severe structural limitations:

1. **Sandboxed `iframe` restrictions:** GAS serves HTML inside `n-XXX-script.googleusercontent.com`, breaking top-level browser routing, blocking OAuth authorized JavaScript origins, and complicating mobile responsive layouts.
2. **Multi-Gmail account failures:** Accessing `script.google.com/macros/s/.../exec` directly as an HTML app failed for users signed into multiple Google accounts in the same browser.
3. **Front-end bundling & performance:** Single-file `HtmlService` templates could not leverage TypeScript, Vite code splitting, lazy-loaded chart/Excel chunks (`recharts`, `xlsx`), or modern offline unit testing (`vitest`, `oxlint`).

At the same time, the backend still relies on Google Apps Script's native access to Google Sheets (8 operational sheets), Google Drive v3 Excel-to-Sheets conversion (`src/Excel.gs`), `UrlFetchApp` for syncing from `3doctor.hss.moph.go.th`, `CacheService`, `LockService`, `PropertiesService`, and `ScriptApp` time-based triggers.

## Decision

Keep a **strictly decoupled two-tier architecture**:

1. **Frontend SPA on Cloudflare Pages (`frontend/` → `https://3doctor-dashboard.pages.dev`):**
   - Stack: React 19, Vite 8, TypeScript, Tailwind CSS v4, shadcn/ui (`new-york`), React Router v7 (`createBrowserRouter` with lazy routes), TanStack Query v5, Recharts 3, and lazy-loaded SheetJS (`xlsx`).
   - SPA fallback routing via `frontend/public/_redirects` (`/* /index.html 200`).
   - API URL configured via build-time environment variable `VITE_API_URL` (`frontend/.env.example` tracks placeholders only).
2. **Backend JSON API & Sync Pipeline on Google Apps Script V8 (`src/*.gs`, 13 files + `appsscript.json`):**
   - `src/Entry.gs` exposes `doGet(e)` and `doPost(e)` dispatching `?action=...` (GET) or JSON body `{ action, token, ... }` (POST) to pure JSON responses via `ContentService` (`jsonOut()`).
   - **CORS-safe transport (`frontend/src/lib/api.ts`):** Read endpoints use `GET` with query parameters (no CORS preflight); write/auth endpoints (`exchangeCode`, `logout`, `runFetch`, legacy `verifyGoogleToken`) use `POST` with `Content-Type: text/plain;charset=utf-8` so browsers never issue `OPTIONS` preflight requests (which Apps Script web apps cannot answer).
   - **Cold-start mitigation (`frontend/src/lib/auth.ts`, `LoginPage`):** GAS containers go cold after ~5 minutes idle (20–30s cold start, which can expire Google's HTTP `302` `user_content_key` redirect). `LoginPage` invokes unauthenticated `?action=ping` (`warmupApi()`) on mount, and `getOAuthUrl()` retries up to 3 times with backoff on `404`/`429`/`5xx`/timeout.
3. **Persistence in 8 Google Sheets:** `NCDS_DATA`, `CARB_DATA`, `ELDERLY_WAIT`, `ELDERLY_OK`, `META`, `USERS`, `UNITS`, `AUDIT_LOG` (see [GLOSSARY.md](../../GLOSSARY.md)).

## Alternatives Considered

- **Option A — Retain monolithic GAS `HtmlService` frontend:** Rejected due to iframe sandbox OAuth blocks, multi-account redirect errors, and poor mobile/DX scalability.
- **Option B — Migrate backend & database to Cloudflare Workers + D1/PostgreSQL:** Rejected because staff at สสอ.สอง actively inspect, back up, and administer `USERS`, `UNITS`, `AUDIT_LOG`, and raw data directly inside Google Sheets with zero recurring hosting cost, and `src/Excel.gs` relies on Google Drive's built-in `.xlsx` conversion.

## Consequences

### Positive
- Clean browser origin (`https://3doctor-dashboard.pages.dev`) eliminates GAS iframe sandbox restrictions and enables standard OAuth callback handling (`/auth/callback`).
- Fast edge-cached SPA delivery with route/tab code splitting (`NcdsDashboard`, `CarbDashboard`, `ElderlyDashboard`) and on-demand SheetJS loading (~300KB deferred until export).
- Preserves zero-cost Sheets operational familiarity for สสอ.สอง admins.

### Negative / Trade-offs
- Two independent deployment pipelines: Cloudflare Pages for `frontend/` and manual `clasp` workflow for `src/*.gs` + `appsscript.json`.
- Frontend must accommodate GAS constraints: no `OPTIONS` preflight (`text/plain` POST), HTTP `302` redirects to `script.googleusercontent.com`, 100KB `CacheService` entry limit (`safeCachePut`), and GAS container cold starts.
- Contract types in `frontend/src/types/api.ts` must stay synchronized with `src/ClientApi.gs`, `src/SyncApi.gs`, and `src/UserAuth.gs`.

### Invariants & Guardrails
- `frontend/` must remain strictly free of GAS globals/imports; `src/*.gs` must remain strictly free of DOM, React, or Node.js globals.
- Preserve the 8-sheet Google Sheets contract and the confirmed Cloudflare Pages production URL (`https://3doctor-dashboard.pages.dev`).

## References

- [appsscript.json](../../appsscript.json), [src/Config.gs](../../src/Config.gs), [src/Entry.gs](../../src/Entry.gs)
- [frontend/src/lib/api.ts](../../frontend/src/lib/api.ts), [frontend/src/lib/auth.ts](../../frontend/src/lib/auth.ts), [frontend/public/_redirects](../../frontend/public/_redirects)
- [GLOSSARY.md](../../GLOSSARY.md), [PRODUCT.md](../../PRODUCT.md)
