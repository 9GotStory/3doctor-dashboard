# ADR-0006: Multi-Year Fiscal Year Partitioning, Automatic Oct-1 Auto-Sync & CodeIgniter 4 CSRF Sync Pipeline

- **Status:** Amended by [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md) (Multi-year Thai fiscal year rules, permanent retention & CI4 CSRF protocol preserved 100%; per-year Google Sheets persistence replaced by Cloudflare D1 `budget_year` + `sync_run_id` tables in v6.0.0)
- **Date:** 2026-12-15
- **Scope:** Backend (`src/*.gs`), Frontend (`frontend/`), Data Persistence, Operations

---

## Context

> _Contradicts [ADR-0001](0001-react-cloudflare-frontend-and-gas-sheets-backend.md) (Decoupled React/Cloudflare Pages Frontend and GAS/Google Sheets Backend — fixed 8-sheet persistence contract), but worth reopening because multi-year historical viewing requires per-year data partitioning while keeping zero-migration compatibility with existing live `2569` sheets._

Since **October 1, 2026** (start of Thai fiscal year **2570**, running Oct 1 – Sep 30 in `Asia/Bangkok`), scheduled and manual syncing from `https://3doctor.hss.moph.go.th` stopped across all four modules (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`), the web dashboard remained hardcoded to `ปีงบประมาณ 2569`, and the Sync Console offered no fiscal year selector.

Investigation of live `META` state and browser network traces against `3doctor.hss.moph.go.th` identified **four compounding root causes**:

1. **Hardcoded fiscal year `2569`:**
   - `src/Config.gs` hardcoded `report_budget=2569` (`NCDS`) and `bgYear=2569` (`ELDERLY_WAIT`, `ELDERLY_OK`), while `CARB` (`export-carb-health`) omitted `report_budget` entirely (upstream now expects `report_budget=<YEAR>`).
   - `frontend/src/components/layout/header.tsx` hardcoded `อำเภอสอง จังหวัดแพร่ • ปีงบประมาณ 2569`.
   - `Entry.gs`, `ClientApi.gs`, `SyncApi.gs`, `Fetch.gs`, Dashboard, and Sync Console had no `budgetYear` parameter or UI selector.
2. **Upstream CodeIgniter 4 session cookie rename:**
   - `3doctor.hss.moph.go.th` upgraded from CodeIgniter 3 (`ci_session`) to CodeIgniter 4 (`3doctor_ci4_session`). `doLogin()` in `src/Auth.gs` checked only `allCookies["ci_session"]`, causing every login attempt to fail after the portal upgrade.
3. **CodeIgniter 4 CSRF enforcement & per-request token rotation:**
   - All four export POST endpoints (`export-osm-ncds`, `export-carb-health`, `export-elderly-wait`, `export-elderly-success`) now require `csrf_test_name` matching `csrf_cookie_name`, refreshed via `GET /main/csrf/refresh` before exporting, and rotate `Set-Cookie: csrf_cookie_name` on each POST.
4. **Auto-retry lockout, cache invalidation gap & silent diagnostics:**
   - Once `RETRY_COUNT` reached `RETRY_MAX` (`5`), subsequent 6-hour scheduled `fetchAll()` runs never reset `RETRY_COUNT` and repeatedly marked `NCDS_lastStatus` as `❌ หยุดลองใหม่แล้ว`.
   - An early return path on full `fetchAll()` success skipped `invalidateElderlyCache()`.
   - `doLogin()` and `fetchExcel()` did not forward PII-masked failure reasons to Sync Console `Terminal` logs.

## Decision

Evolve the persistence model, sync pipeline, API contract, and UI to support **multi-year Thai fiscal years (`ปีงบประมาณ`)** and **CodeIgniter 4 CSRF rotation** with zero manual data migration for live `2569` sheets:

### 1. Sheet & `META` Partitioning (`4 Fixed Operational Sheets + 4 Per-Year Data Sheets`)

- **4 Fixed Operational Sheets (unchanged):** `META`, `USERS`, `UNITS`, `AUDIT_LOG`.
- **4 Per-Year Data Sheets (`src/Config.gs` — `getSheetNameForYear()`, `getMetaKeyForYear()`):**
  - **Zero-migration legacy baseline (`CONFIG.LEGACY_BUDGET_YEAR = "2569"`):** Retains un-suffixed sheet names (`NCDS_DATA`, `CARB_DATA`, `ELDERLY_WAIT`, `ELDERLY_OK`) and un-suffixed `META` key prefixes (`NCDS_*`, `CARB_*`, `ELDERLY_WAIT_*`, `ELDERLY_OK_*`).
  - **All other fiscal years (`2570`, `2571`, `2568`, ...):** Uses `<BASE_SHEET>_<YEAR>` (e.g. `NCDS_DATA_2570`, `CARB_DATA_2570`, `ELDERLY_WAIT_2570`, `ELDERLY_OK_2570`) and `<BASE_META_KEY>_<YEAR>_*` (e.g. `NCDS_2570_updatedAt`, `NCDS_2570_lastStatus`, `NCDS_2570_lastRun`).
- **Retention Policy (PO-approved):** Retain **all fiscal years that have data** permanently; never auto-delete historical data sheets or `META` entries.

### 2. Thai Fiscal Year Calculation, Strict Validation & Year Discovery

- **UTC+7 Rollover (`getCurrentBudgetYear(now)` in `src/Config.gs` and `frontend/src/lib/budget-year.ts`):** Pure fixed UTC+7 (`Asia/Bangkok`, no DST) calculation where October 1 00:00:00 ICT rolls over to the next Buddhist Era fiscal year (`month >= 10 ? ceYear + 1 : ceYear`, then `+ 543`).
- **Fail-Closed Input Validation (`normalizeBudgetYear(budgetYear)`):** Accepts only 4-digit integer values within `[2565, 2650]` (`CONFIG.MIN_BUDGET_YEAR`..`CONFIG.MAX_BUDGET_YEAR`). Returns `null` (fail-closed) on any malformed, non-integer, out-of-range, or sheet-name injection input (such as `USERS` or `../META`).
- **Dynamic Payload & Module Resolution (`buildModulePayload()`, `resolveModules()` in `src/Config.gs`):** Injects `report_budget=<YEAR>` for `NCDS` and `CARB`, and `bgYear=<YEAR>` for `ELDERLY_WAIT` and `ELDERLY_OK`, resolving year-partitioned `sheet` and `metaKey` per module.
- **Discovery & Smart Defaults (`getBudgetYearsInfo()`, `resolveDefaultBudgetYear()` in `src/Sheet.gs`):** Scans legacy sheets, `<BASE>_<YEAR>` sheets, and `META` rows to return `{ currentBudgetYear, defaultBudgetYear, availableYears, syncedYears }` sorted descending. `defaultBudgetYear` prefers `currentBudgetYear` once synced and otherwise falls back to the newest synced year so legacy `2569` data stays visible on Dashboard after Oct-1 rollover until the new year syncs.

### 3. Automatic Oct-1 Auto-Sync & Retry Reset (`src/Fetch.gs`, `src/Retry.gs`)

- Scheduled 6-hour `fetchAll(budgetYear)` treats GAS time-trigger event objects as omitted, computes `getCurrentBudgetYear()`, clears prior `RETRY_COUNT` lockout state, persists `RETRY_BUDGET_YEAR`, executes all four modules for that fiscal year under `LockService`, schedules `retryFetch()` for any failed modules of `RETRY_BUDGET_YEAR`, and **always** calls `invalidateElderlyCache()` (bumping `CACHE_VER`).
- `retryFetch()` reads `RETRY_BUDGET_YEAR` (falling back to `getCurrentBudgetYear()`) and retries only failed modules for that target fiscal year up to `CONFIG.RETRY_MAX` (`5`) attempts with a 10-minute delay.

### 4. CodeIgniter 4 Session & CSRF Refresh/Rotation Flow (`src/Auth.gs`, `src/Excel.gs`)

- **Login (`doLogin(pid, password, logFn)`):**
  1. `GET /main/login` → extracts cookies and CSRF hidden inputs via `extractLoginCsrfFields()` (supporting `csrf_token`, `csrf_test_name`, hybrid forms, and `csrf_cookie_name` cookie fallback).
  2. `POST /main/checkLogin` with extracted CSRF fields + `pid` + `password` → merges `Set-Cookie` headers and resolves session cookie via `getSessionCookieValue()` in priority order: `3doctor_ci4_session` (CI4) → `ci_session` (legacy CI3) → first `*session*` cookie.
  3. Emits PII-masked diagnostics via `maskPII()` to optional `logFn` for Sync Console visibility.
- **3-Step Export (`fetchExcel(session, url, payload, refererPath, logFn)`):**
  1. `refreshCsrfToken()` calls `GET /main/csrf/refresh`, merges rotated `Set-Cookie` headers via `updateSessionCookies()`, and parses the token via `extractCsrfFromRefreshBody()` (falling back to rotated `csrf_cookie_name`).
  2. `appendCsrfToPayload()` injects/replaces `csrf_test_name` in the export POST payload; `POST` returns `{ filePath, fileName }` and rotates `Set-Cookie` headers via `updateSessionCookies()`.
  3. `GET /main/generate_excel?download=1&file=...` downloads the Excel binary using the freshly rotated cookies and updates session cookies again.

### 5. Multi-Year API, Year-Isolated Caching, Frontend Selectors & GAS-First Deployment

- **API Surface (`src/Entry.gs`, `src/ClientApi.gs`, `src/SyncApi.gs`, `frontend/src/lib/api.ts`):**
  - Added `getBudgetYears` (`STAFF`+, cached 10 min under `budgetYears_v<CACHE_VER>`).
  - Added optional `budgetYear` parameter to `getNcdsJson`, `getCarbJson`, `getTambons` (falls back to newest synced `NCDS_DATA` sheet when the selected year has no NCDS data yet, still filtered via `filterByTambon()`), `getElderlyJson`, `getElderlyScreened`, `getSyncStatus`, and `runFetch`.
  - Scoped `CacheService` keys include `CACHE_VER`, `budgetYear`, `scopeHash`, and `user.role` (`elderlyJson_v<VER>_<YEAR>_<SCOPE>_<ROLE>_<TAMBONS>`, `eScr_v<VER>_<YEAR>_<SCOPE>_<ROLE>_<PAGE>_<TAMBON>_<RESULT>`, `tambons_v<VER>_<YEAR>_<SCOPE>_<ROLE>`).
- **Frontend UX (`frontend/src/pages/dashboard-page.tsx`, `sync-console-page.tsx`, `header.tsx`):**
  - `Header` renders dynamic `อำเภอสอง จังหวัดแพร่ • ปีงบประมาณ {displayBudgetYear}`.
  - Dashboard `GlobalFilterBar` adds a fiscal year `<select>` (`aria-label="เลือกปีงบประมาณ"`) defaulting to `defaultBudgetYear` and gracefully falling back to `getCurrentBudgetYear()` if `getBudgetYears` is unavailable.
  - Sync Console adds a fiscal year `<select>` (`aria-label="เลือกปีงบประมาณสำหรับ Sync"`) defaulting to `currentBudgetYear`, offering all `availableYears` plus 2 prior backfill years (`SYNC_BACKFILL_YEARS = 2`), along with an Auto-Sync target-year banner.
  - Client-side `.xlsx` exports include `budgetYear` in filenames (`ncds_<YEAR>_YYYY-MM-DD.xlsx`, `carb_<YEAR>_YYYY-MM-DD.xlsx`, `elderly_wait_<YEAR>_YYYY-MM-DD.xlsx`, `elderly_screened_<YEAR>_YYYY-MM-DD.xlsx`).
- **GAS-First Deployment Order:**
  - Always deploy the **GAS Backend** (`./deploy.sh` / `./deploy.ps1`) **before** deploying the **Cloudflare Pages Frontend**, so `getBudgetYears` and `budgetYear` parameters are live before clients issue multi-year requests.

## Alternatives Considered

- **Option A — Append all fiscal years into the original 4 data sheets with a `budget_year` column:** Rejected because combining multiple years into single sheets bloats `getDataRange()` reads (risking GAS execution timeouts and `CacheService` 100KB limits) and requires migrating live `2569` data sheets.
- **Option B — Rename existing `2569` sheets to `*_2569` and migrate `META` keys:** Rejected because renaming live production sheets introduces unnecessary cutover risk and downtime; retaining un-suffixed `2569` as `LEGACY_BUDGET_YEAR` achieves zero-migration compatibility.
- **Option C — Overwrite the 4 data sheets each October 1 (discarding historical years):** Rejected by the Product Owner; สสอ.สอง needs side-by-side historical viewing across all synced fiscal years.
- **Option D — Reuse a single static CSRF token from login across all 4 module exports:** Rejected because CodeIgniter 4 rotates `csrf_cookie_name` after each POST; skipping `GET /main/csrf/refresh` or `updateSessionCookies()` causes HTTP `403` failures on subsequent module exports.

## Consequences

### Positive
- Zero-migration upgrade path for live `2569` sheets and `META` keys.
- Automatic October 1 fiscal year rollover (`Asia/Bangkok`) without annual code edits, plus permanent retention of every synced fiscal year.
- Restores reliable syncing against `3doctor.hss.moph.go.th` (CodeIgniter 4) with PII-masked Sync Console diagnostics and eliminates `RETRY_COUNT` lockouts.
- Year- and role-isolated caching preserves PDPA/RBAC/Tambon security invariants across all fiscal years.

### Negative / Trade-offs
- Workbook sheet count grows by 4 sheets per additional synced fiscal year (subject to Google Sheets' 10-million-cell workbook ceiling; manageable for district-level datasets).
- `getBudgetYearsInfo()` scans workbook sheet names and `META` on cache miss (mitigated by 10-minute `budgetYears_v<CACHE_VER>` caching).
- Cross-tier multi-year releases require strict GAS-first deployment ordering before Cloudflare Pages frontend rollout.

### Invariants & Guardrails
- Every `budgetYear` input **must** pass `normalizeBudgetYear()` (`2565..2650`, fail-closed); never interpolate raw user input into sheet names or `META` keys.
- Never rename or auto-delete `2569` legacy baseline sheets or historical `<BASE_SHEET>_<YEAR>` data sheets.
- Every scoped `CacheService` key **must** include `CACHE_VER`, `budgetYear`, `scopeHash`, and `user.role`; `fetchAll()`, `retryFetch()`, and `runFetch()` **must** call `invalidateElderlyCache()` on completion.
- Keep strictly `appsscript.json` + 13 `src/*.gs` files in the GAS upload manifest (per [ADR-0005](0005-governance-isolation-and-deployment-guards.md)) and deploy GAS backend before Cloudflare Pages frontend.
- To challenge this ADR, flag the conflict explicitly per [docs/agents/domain.md](../agents/domain.md):
  > _Contradicts ADR-0006 (Multi-Year Fiscal Year Partitioning, Automatic Oct-1 Auto-Sync & CodeIgniter 4 CSRF Sync Pipeline), but worth reopening because…_

## References

- Backend: [src/Config.gs](../../src/Config.gs), [src/Auth.gs](../../src/Auth.gs), [src/Excel.gs](../../src/Excel.gs), [src/Fetch.gs](../../src/Fetch.gs), [src/Retry.gs](../../src/Retry.gs), [src/Sheet.gs](../../src/Sheet.gs), [src/ClientApi.gs](../../src/ClientApi.gs), [src/SyncApi.gs](../../src/SyncApi.gs), [src/Entry.gs](../../src/Entry.gs)
- Frontend: [frontend/src/lib/budget-year.ts](../../frontend/src/lib/budget-year.ts), [frontend/src/lib/api.ts](../../frontend/src/lib/api.ts), [frontend/src/types/api.ts](../../frontend/src/types/api.ts), [frontend/src/components/layout/header.tsx](../../frontend/src/components/layout/header.tsx), [frontend/src/pages/dashboard-page.tsx](../../frontend/src/pages/dashboard-page.tsx), [frontend/src/pages/sync-console-page.tsx](../../frontend/src/pages/sync-console-page.tsx)
- Related ADRs & Docs: [ADR-0001](0001-react-cloudflare-frontend-and-gas-sheets-backend.md), [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md), [ADR-0005](0005-governance-isolation-and-deployment-guards.md), [GLOSSARY.md](../../GLOSSARY.md), [PRODUCT.md](../../PRODUCT.md), [DESIGN.md](../../DESIGN.md), [docs/ADMIN_GUIDE.md](../ADMIN_GUIDE.md)
- GitHub Spec & Sub-Tickets: Parent Spec `#7`, Sub-Issues `#8`, `#9`, `#10`, `#11`
