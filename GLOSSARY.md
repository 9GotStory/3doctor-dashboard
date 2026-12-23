# Domain Glossary — 3Doctor Dashboard (สสอ.สอง)

Canonical domain vocabulary and Sheet-to-Entity mapping for **`9GotStory/3doctor-dashboard`** (สำนักงานสาธารณสุขอำเภอสอง, อำเภอสอง จังหวัดแพร่). Extracted strictly from the live codebase (`src/*.gs` and `frontend/src/*`) as an **As-Is** single-context glossary.

Use the exact terms below in specs, issues, ADRs, tests, and code reviews, and avoid synonyms listed under **_Avoid_**. See [docs/agents/domain.md](docs/agents/domain.md) for usage rules.

---

## Core Domain Terms

### Organization & Service Units

- **สสอ.** *(สำนักงานสาธารณสุขอำเภอ — District Public Health Office)*
  District-level health administration office. In this project, specifically **สสอ.สอง** (อำเภอสอง จังหวัดแพร่, province code `54-แพร่`, district code `5406-สอง`). District staff operate with `SUPER_ADMIN` or `ADMIN` access (see [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md)). Formatted as `สสอ.` by `formatUnitName()` (`src/client/lib/unit.ts`).
  - _Avoid_: `DHO`, `district office`, `HQ` (when naming Thai organizational units in user-facing or domain contexts).

- **รพ.สต.** *(โรงพยาบาลส่งเสริมสุขภาพตำบล — Subdistrict Health Promoting Hospital)*
  Primary care service unit operating at the subdistrict (`ตำบล`) level. Unit heads (`UNIT_ADMIN`) and staff (`STAFF`) view records scoped to their assigned `ตำบล`. Formatted as `รพ.สต.` by `formatUnitName()`.
  - _Avoid_: `clinic`, `PCU`, `subdistrict hospital`, `branch` (use `รพ.สต.` or "service unit" / `หน่วยบริการ`).

- **สสช.** *(สถานบริการสาธารณสุขชุมชน — Community Health Center)*
  Community-level health service unit appearing in the `สังกัดหน่วยบริการ` column of 3doctor exports alongside `รพ.สต.` and `โรงพยาบาลสอง` (shortened to `รพ.สอง`). Formatted as `สสช.` by `formatUnitName()`.
  - _Avoid_: `health post`, `community clinic` (use `สสช.`).

- **อสม.** *(อาสาสมัครสาธารณสุขประจำหมู่บ้าน — Village Health Volunteer)*
  Community health volunteer tracked as the primary row entity in `NCDS_DATA` and `CARB_DATA`, and referenced as the responsible screener/caretaker (`อสม.รับผิดชอบ`, `ผู้คัดกรอง`) in elderly screening records.
  - _Avoid_: `VHV` (in Thai UI copy), `agent`, `member`, `worker`.

- **ตำบล** *(Subdistrict)*
  Native Thai administrative subdistrict column (`ตำบล`) present directly in all four per-year 3doctor export datasets (`ncds_records`, `carb_records`, `elderly_wait_records`, `elderly_ok_records`) and normalized in `subdistricts` (8 canonical Song District subdistricts `540601`–`540608`). Drives the global multi-select filter dimension (`TambonMultiSelect`, `GET /api/tambons`) and primary-key range scans, while row-level access scoping for `UNIT_ADMIN`/`STAFF` is tightened to **Service-Unit Scoping** ([ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md)).
  - _Avoid_: `zone`, `area`, `sub-area`.

---

### Fiscal Year & Multi-Year Partitioning

- **ปีงบประมาณ (`budgetYear` / Thai Fiscal Year)**
  Thailand's public-sector Buddhist Era (`พ.ศ.`) fiscal year running **October 1 – September 30** in `Asia/Bangkok` (fixed UTC+7, no DST). Computed purely by `getCurrentBudgetYear(now)` in `src/Config.gs` and `frontend/src/lib/budget-year.ts` (e.g., `2026-09-30 23:59:59 ICT` → `"2569"`, `2026-10-01 00:00:00 ICT` → `"2570"`).
  - **Strict Validation (`normalizeBudgetYear()`):** Accepts only 4-digit integers in `2565..2650` (`CONFIG.MIN_BUDGET_YEAR`..`CONFIG.MAX_BUDGET_YEAR`) and fails closed (`null`) on malformed or injection inputs.
  - **Zero-Migration Partitioning (`getSheetNameForYear()`, `getMetaKeyForYear()`, [ADR-0006](docs/adr/0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md)):** Legacy baseline year `CONFIG.LEGACY_BUDGET_YEAR = "2569"` retains un-suffixed sheet names (`NCDS_DATA`, `CARB_DATA`, `ELDERLY_WAIT`, `ELDERLY_OK`) and un-suffixed `META` prefixes (`NCDS_*`, `CARB_*`, `ELDERLY_WAIT_*`, `ELDERLY_OK_*`). All other fiscal years (`2570`, `2571`, `2568`, …) use `<BASE_SHEET>_<YEAR>` and `<BASE_META_KEY>_<YEAR>_*`. All synced fiscal years are retained permanently.
  - **Year Discovery & Defaults (`getBudgetYearsInfo()` / `getBudgetYears`):** Returns `{ currentBudgetYear, defaultBudgetYear, availableYears, syncedYears }` sorted descending. Dashboard defaults to `defaultBudgetYear` (`currentBudgetYear` once synced, otherwise newest synced year); Sync Console defaults to `currentBudgetYear` and includes up to 2 prior backfill years (`SYNC_BACKFILL_YEARS = 2`).
  - _Avoid_: hardcoding `2569`, calendar year (`ค.ศ.` / Jan–Dec), `fiscal_year` (the canonical API/code parameter name is `budgetYear`), or auto-deleting historical year sheets.

---

### Dashboard Modules & Clinical Concepts

- **5 บทบาท NCDs** *(NCDs Module — ต่อสู้โรค NCDs)*
  Dashboard module (`NCDS`, sheet `NCDS_DATA` for `2569` / `NCDS_DATA_<YEAR>` for other years, endpoint `getNcdsJson(token, budgetYear)`, export `export-osm-ncds` with dynamic `report_budget=<budgetYear>` via `buildModulePayload()`) tracking non-communicable disease volunteer activities. Tracks **6 status columns** per อสม. (`NCDS_STATUSES` in `frontend/src/features/ncds/types.ts`):
  1. `สถานะการคัดกรองตนเอง` (`คัดกรองตนเอง` — self-screening)
  2. `สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป` (`คัดกรองปชช.` — screening citizens aged 35+)
  3. `สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ` (`ให้คำแนะนำ` — 3อ 2ส behavioral guidance)
  4. `สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)` (`สร้าง อสค.` — Family Health Volunteer setup)
  5. `สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่` (`เยี่ยมบ้าน` — home visits with staff)
  6. `สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน` (`รณรงค์ NCDs` — community campaign participation)
  A status value is treated as complete (`isStatusDone`) when it starts with `ดำเนินการสำเร็จ` (including `(N คน)` counts) or equals `ผ่าน` / `done` / `true` / `1`.
  - _Avoid_: `NCD` (singular, when referring to the `NCDS` module), `chronic disease module`, assuming only 5 columns exist (self-screening + 5 roles = 6 tracked columns), or hardcoding `report_budget=2569`.

- **นับคาร์บ (CARB)** *(ชวนนับคาร์บ — Carbohydrate Counting Module)*
  Dashboard module (`CARB`, sheet `CARB_DATA` for `2569` / `CARB_DATA_<YEAR>` for other years, endpoint `getCarbJson(token, budgetYear)`, export `export-carb-health` with dynamic `report_budget=<budgetYear>` via `buildModulePayload()`) tracking carbohydrate-counting health promotion activities across **2 status columns** per อสม. (`CARB_STATUSES` in `frontend/src/features/carb/types.ts`):
  1. `สถานะนับคาร์บตนเอง` (`นับคาร์บตนเอง` — self carb counting)
  2. `สถานะนับคาร์บประชาชน` (`นับคาร์บประชาชน` — helping citizens count carbs)
  - _Avoid_: `nutrition`, `diet`, `keto`, `carb tracker`, omitting `report_budget` on export.

- **คัดกรองผู้สูงอายุ 9 ด้าน** *(Elderly 9-Dimension Screening Module)*
  Dashboard module (`ELDERLY`, split into two per-year sheets/exports with dynamic `bgYear=<budgetYear>` via `buildModulePayload()`: `ELDERLY_WAIT` / `ELDERLY_WAIT_<YEAR>` via `export-elderly-wait` and `ELDERLY_OK` / `ELDERLY_OK_<YEAR>` via `export-elderly-success`). Served via two endpoints:
  - `getElderlyJson(token, tambon, budgetYear)` — returns `budgetYear`, `wait` records, pre-aggregated `screened.summary` (`normal`, `risk`, per-`tambons`, and `dimCounts` across 9 dimensions matched by `ผลการคัดกรอง_ด้านที่ 1` or `/^ด้านที่\s*\d+$/`), and unfiltered `allTambons`.
  - `getElderlyScreened(token, page, tambon, resultFilter, budgetYear)` — server-paginated (`PAGE_SIZE = 50`) screened list with `ปกติ` (normal) / `เสี่ยง` (at-risk) filter and Buddhist Era (`พ.ศ.`) birth year conversion via `formatBirthYear()`.
  - _Avoid_: `senior module`, `geriatric`, `10 dimensions`, hardcoding `bgYear=2569`, or loading all `ELDERLY_OK` rows into a single unpaginated JSON payload.

---

### Access Control, Privacy & Operations

- **RBAC Roles** *(Four-Tier Role-Based Access Control — [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md))*
  Frozen role enum `ROLES` and numeric hierarchy `ROLE_RANK` in `src/shared/auth.ts`, enforced by `hasRole()` and `requireAuth()` in `src/worker/middleware/auth.ts`:
  - `SUPER_ADMIN` (rank `4`, UI badge `Super Admin`) — สสอ.สอง system administrators & operators; unrestricted district-wide view (`scope = []`), unmasked names, full access to **ทะเบียนประชากร (`/personal`)**, and exclusive access to **Sync Console (`/sync`, `/api/sync/*`)**.
  - `ADMIN` (rank `3`, UI badge `Admin`) — สสอ.สอง district staff users; unrestricted district-wide view (`scope = []`), unmasked names, and read-only access to **ทะเบียนประชากร (`/personal`)**, without Sync Console access (`403`).
  - `UNIT_ADMIN` (rank `2`, UI badge `หัวหน้า`) — รพ.สต. unit heads; Tambon-scoped Dashboard view and server-side PDPA name masking. Denied `/personal` and `/sync` (`403`).
  - `STAFF` (rank `1`, UI badge `เจ้าหน้าที่`) — รพ.สต. / อสม. staff; same runtime scope and masking as `UNIT_ADMIN`, reserved as a distinct role tier for auditing and future permission refinement. Denied `/personal` and `/sync` (`403`).
  - _Avoid_: `USER`, `VIEWER`, `MANAGER`, `OWNER` (use exact enum names `SUPER_ADMIN`, `ADMIN`, `UNIT_ADMIN`, `STAFF`).

- **ทะเบียนประชากร (`Personal Registry` / `PERSONAL`)** *([ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md))*
  Master non-fiscal-year citizen registry (`personal_records` + `personal_sync_meta`) synced via a **2-Stage Incremental Resumable Sync** from `3doctor.hss.moph.go.th` (`PersonalController/fetch_personal` + `PersonalController/modalPersonal`). Keyed by upstream `personal_id`, enriched with 9-digit `hospcode` (`สังกัดหน่วยบริการ`, optionally mapped via `units.hospcode9`), 3-doctor assignments, elderly dependency group, อสค. status, and 7 chronic disease groups. Accessible strictly read-only at `/personal` (`/api/personal/*`) for **`SUPER_ADMIN`** and **`ADMIN`** only (excluded from `/` Dashboard and non-district roles).
  - _Avoid_: `patient registry`, `population dashboard`, storing plaintext `เลขบัตรประชาชน` in D1, or exposing personal registry rows to `UNIT_ADMIN`/`STAFF`.

- **Service-Unit Scoping** *(Row-Level Access Scoping — [ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md))*
  Server-side data isolation enforced on every dashboard endpoint (`/api/ncds`, `/api/carb`, `/api/elderly`, `/api/elderly/screened`, `/api/tambons`). `resolveUserAccessScope()` returns unrestricted district-wide access for `SUPER_ADMIN`/`ADMIN`, resolves active `users.unit_code` assignments + their covered `villages` tambons for `UNIT_ADMIN`/`STAFF` (filtering both `tambon IN (...)` and `unit_code IN (...)`), and fails closed (`['__NO_UNIT__']` / `['__NO_TAMBON__']`, 0 rows) when no active unit is assigned. Prevents cross-unit exposure inside subdistricts shared by 2–3 รพ.สต.
  - _Avoid_: client-only filtering or widening `UNIT_ADMIN`/`STAFF` scope beyond assigned active service units.

- **PDPA Name Masking** *(Server-Side Personal Data Masking)*
  In-transit and display privacy control complying with Thailand's Personal Data Protection Act (PDPA):
  - **`maskName(name)`** (`src/Utils.gs`): length-based adaptive masking applied per whitespace-separated word (`len === 1` unchanged; `len 2–3` keeps 1 char + `*`; `len 4–6` keeps 2 chars + `**`; `len 7+` keeps 3 chars + `(len - 3)` stars).
  - Applied **server-side** whenever `!isDistrictRole(user)` (`UNIT_ADMIN` / `STAFF`) across the exact whitelisted columns `ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, and `อสม.รับผิดชอบ` (while keeping `คำนำหน้า` unmasked for readability).
  - Cache isolation: `CacheService` keys for `getElderlyJson`, `getElderlyScreened`, and `getTambons` include `CACHE_VER`, `budgetYear`, `scopeHash`, and `user.role` to prevent cross-year and cross-role cache collisions (unmasked `SUPER_ADMIN` payloads leaking to non-admin roles).
  - **`maskPII(text)`** (`src/Utils.gs`): defense-in-depth log redaction utility scrubbing 13-digit Thai national IDs (plain or dashed), Thai mobile numbers (`06`/`08`/`09`, `+66`), and sensitive JSON keys (`tel`, `phone`, `mobile`, `ชื่อ-นามสกุล`, `fullName`, `name`, `เลขบัตรประชาชน`, `idCard`, `pid`).
  - _Avoid_: client-side-only masking, wildcard substring header matching (`indexOf('ชื่อ')`), logging raw citizen PII/PIDs.

- **Sync Console**
  `SUPER_ADMIN`-only administrative view at route `/sync` (`frontend/src/pages/sync-console-page.tsx`, dark surface) backed by `src/SyncApi.gs` (`getSyncStatus(token, budgetYear)`, `runFetch(token, moduleKey, budgetYear)`) and `src/Fetch.gs` (`fetchAll(budgetYear)`, `retryFetch()`). Logs in once to `3doctor.hss.moph.go.th` (CodeIgniter 4: `3doctor_ci4_session` → `ci_session` → `*session*`, `extractLoginCsrfFields()`) using `ScriptProperties` credentials (`LOGIN_PID`, `LOGIN_PASSWORD`), acquires `LockService.getScriptLock()` (`LOCK_TIMEOUT_MS = 30000`), fetches module Excel exports via a 3-step CSRF-rotating pipeline (`GET /main/csrf/refresh` → `POST` with `csrf_test_name` → `GET` binary blob, updating `Set-Cookie` headers after every response in `src/Excel.gs`), converts them via Google Drive API v3 multipart upload into temporary Spreadsheets, writes rows into year-partitioned sheets, deletes temp files, updates year-partitioned `META` keys, and bumps `CACHE_VER` (`invalidateElderlyCache()`). Scheduled 6-hour `fetchAll()` automatically targets `getCurrentBudgetYear()` (Oct-1 rollover in `Asia/Bangkok`), resets prior `RETRY_COUNT` lockouts, and tracks `RETRY_BUDGET_YEAR` for failed-module retries. Supports module keys `NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`, `ELDERLY`, `ALL`.
  - _Avoid_: `sync.html` (legacy retired HTML file), `admin panel` (when referring specifically to the Sync Console), `cron` (GAS uses `ScriptApp` time-based triggers), assuming legacy CI3 `ci_session`-only login without CSRF refresh.

- **Verification Gate**
  The unified offline quality gate (`npm run verify` on v5.7.0; `pnpm verify` on v6.0.0 per [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md)) plus secret scan (`gitleaks dir . --redact=100`) that must pass before committing or deploying (`AGENTS.md`). Runs offline governance/PDPA hygiene, typechecking, linting, unit & backend integration tests (Node VM 4-seam harness in v5.7.0; `@cloudflare/vitest-plugin` Miniflare + D1 in v6.0.0), and offline production build — strictly separated from online dependency installation.
  - _Avoid_: using `clasp run runAllTests`, live GAS calls, or remote Cloudflare credentials as an offline gate.

---

### Cloudflare Workers + D1 Migration Concepts ([ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md) / v6.0.0)

- **Worker Proxy-Fetch (`POST /api/sync/fetch-raw`)**
  Cloudflare Workers Free (`10ms` CPU limit) sync pattern where the Worker executes strictly I/O-bound CodeIgniter 4 login + `GET /main/csrf/refresh` + export `POST` + `GET /main/generate_excel` at **`colo: "BKK"`** using Worker Secrets (`LOGIN_PID`, `LOGIN_PASSWORD`) and streams raw `.xlsx` bytes back to the authenticated caller (`SUPER_ADMIN` browser or `TH Sync Runner`) without parsing `.xlsx` inside the Worker (`< 2ms` CPU).
  - _Avoid_: parsing `.xlsx` inside a Workers Free isolate (risks Error 1102 `10ms` CPU timeout), or storing MOPH credentials outside Worker Secrets.

- **TH Sync Runner (`scripts/th-sync-runner.mjs`)**
  Headless Node.js CLI scheduled daily (`08:00 ICT`) on a Thailand workstation/mini-PC/VPS to trigger automatic multi-year syncing (including Oct-1 `getCurrentBudgetYear()` rollover). Authenticates to `/api/sync/*` using a rotatable `SYNC_RUNNER_TOKEN` (`Authorization: Bearer`, verified via `crypto.subtle.timingSafeEqual`), ensuring Cloudflare Anycast routes outbound requests through **`colo: "BKK"`** without operating a proxy server or storing MOPH credentials on the cron host.
  - _Avoid_: relying on Cloudflare Workers Cron Triggers (`scheduled()`) for direct `3doctor.hss.moph.go.th` requests (Cron does not guarantee Thailand `colo: "BKK"` and gets dropped by `uproxy-3`).

- **Content-Hash Skip (`POST /api/sync/touch`)**
  D1 Free Tier write-budget optimization (`100,000` row writes/day). Before staging chunks, the caller computes a deterministic SHA-256 `content_hash` of the canonicalized parsed dataset; when `content_hash` matches `sync_meta.content_hash`, `/api/sync/touch` updates only `last_run` and `last_status` (`1` D1 row write instead of rewriting thousands of unchanged rows).

- **Atomic Staging Swap (`sync_run_id`)**
  Zero-downtime chunked D1 ingest pattern (`POST /api/sync/stage` → `POST /api/sync/chunk` → `POST /api/sync/commit` / `POST /api/sync/abort`). New rows are written under a staged `sync_run_id`; read queries filter by `sync_meta.active_run_id`. On verified commit (`received_rows === expected_rows`), `sync_meta.active_run_id` flips atomically and older runs are pruned; on failure, active live data stays intact (preserving stale-data fallback).

- **PDPA Data Minimization & Encrypted National ID Storage**
  Strict privacy invariants across [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md) and [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md):
  - **`ELDERLY_WAIT` (Zero-Storage):** `เลขบัตรประชาชน` is stripped in `src/shared/excel-parser.ts` and rejected by Worker ingest Zod schemas & D1 `CHECK` constraint so citizen national IDs never enter `elderly_wait_records`.
  - **`ทะเบียนประชากร` (`personal_records`, Encrypted-at-Rest):** National IDs (`citizen_cid`, `doctor1_cid`) are encrypted inside the Worker using **AES-256-GCM** (`PERSONAL_PII_KEY` Worker Secret) with `cid_masked` (`X-XXXX-XXXXX-XX-X`) for table display and `cid_hmac` (HMAC-SHA-256 blind index) for exact 13-digit lookup — zero plaintext national IDs are stored in D1. Full decryption is restricted to `SUPER_ADMIN` / `ADMIN` on `GET /api/personal/:personalId` with `VIEW_PERSONAL_DETAIL` audit logging (`personal_id` only).
  - _Avoid_: persisting plaintext `เลขบัตรประชาชน` in D1, logging raw national IDs, or relying solely on client-side hiding.

---

## D1 Table-to-Entity Mapping ([ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md) / [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md) / [ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md) — 16 Tables)

Defined in `migrations/0001_init.sql` through `migrations/0006_admin_areas_and_unit_scoping.sql` for Cloudflare D1 (`DB` binding). Preserves 100% of multi-year `budget_year` (`2565..2650`), Service-Unit Scoping (`UNIT_ADMIN`/`STAFF`), four-tier RBAC, and PDPA invariants:

| D1 Table | Category | Primary Key / Partition | Purpose & Key Invariants |
| --- | --- | --- | --- |
| `users` | Fixed AuthZ Directory | `email` (normalized) | Authorized Google accounts (`tambon`, `role`, `active`, `unit_code` metadata, `added_at`, `notes`, `updated_at`). Joined live with `sessions` (`active = 1`) for instant revocation. |
| `units` | Fixed Reference Registry | `code` (`TEXT`) | Active `รพ.สต.` / service unit metadata (`name`, `tambon`, `subdistrict_code`, `hospcode9`, `legacy_5digit_code`, `service_type`, `notes`, `active`). Enforces unique active `hospcode9` for `/personal` joins and drives `ADR-0009` Service-Unit Scoping. |
| `audit_log` | Fixed Security & Ops Log | `id` (autoincrement) | Append-only event log (`timestamp_ict`, `email`, `scope`, `action`, PII-masked `details`). |
| `oauth_states` | Auth Transient Store | `state` | One-shot OAuth 2.0 CSRF `state` + PKCE `code_verifier` (`expires_at`, 5-min TTL). Consumed atomically via `DELETE ... RETURNING`. |
| `sessions` | Auth Session Store | `token_hash` (SHA-256 hex) | Server-side rolling 1-hour sessions (`user_email`, `expires_at`, `created_at`, `last_seen_at`). Raw opaque token lives only in `HttpOnly; Secure; SameSite=Lax` cookie. |
| `sync_meta` | Multi-Year Sync Pointer | `(budget_year, module_key)` | Live `active_run_id`, `content_hash`, `row_count`, `updated_at`, `last_run`, `last_status`. |
| `sync_runs` | Staging & Audit Ledger | `run_id` | Tracks `staged` / `committed` / `aborted` chunked ingest runs (`expected_rows`, `received_rows`, `actor_email`, `source`). |
| `ncds_records` | Multi-Year Data (`NCDS`) | `(sync_run_id, tambon, row_index)` | 1 row per **อสม.**; `record_json` stores native 3doctor columns; whitelisted name columns masked server-side for non-`SUPER_ADMIN`. |
| `carb_records` | Multi-Year Data (`CARB`) | `(sync_run_id, tambon, row_index)` | 1 row per **อสม.**; `record_json` stores native 3doctor columns; whitelisted name columns masked server-side for non-`SUPER_ADMIN`. |
| `elderly_wait_records` | Multi-Year Data (`ELDERLY_WAIT`) | `(sync_run_id, tambon, row_index)` | 1 row per awaiting elderly person; `เลขบัตรประชาชน` stripped/rejected before storage; names masked server-side for non-`SUPER_ADMIN`. |
| `elderly_ok_records` | Multi-Year Data (`ELDERLY_OK`) | `(sync_run_id, tambon, row_index)` | Normalized relational columns (`prefix`, `full_name`, `birth_year_be`, `summary_result`, `screener`, `dim1`..`dim9`) for pure-SQL `aggregateScreened()` and 50/page pagination (`< 2ms` CPU). |
| `personal_records` | Master Registry (`PERSONAL`) | `personal_id` (`TEXT PRIMARY KEY`) | Non-fiscal-year citizen master registry (`hospcode`, profile, address, phone, 3 doctors, elderly group, อสค., 7 diseases, `cid_masked`, AES-256-GCM `cid_encrypted`/`doctor1_cid_encrypted`, `cid_hmac`, `is_active`). Strictly `SUPER_ADMIN` / `ADMIN` read-only. |
| `personal_sync_meta` | Master Sync Status (`PERSONAL`) | `id = 1` | Tracks latest Stage 1/Stage 2 counts (`records_total`, `active_count`, `detail_synced_count`), timestamps, status, and `last_colo`. |
| `moph_upstream_session` | Upstream Session Cache | `id = 1` | Single-row AES-256-GCM encrypted CI4 cookie jar (`3doctor_ci4_session`, `csrf_cookie_name`, etc.) with 20-min TTL (`expires_at`) using HKDF domain-separated subkey from `PERSONAL_PII_KEY` so multi-module and Personal Registry syncs share 1 upstream login with automatic 1-time re-login on expiry (`#24`). |
| `subdistricts` | Song District Master (`5406`) | `code` (`540601`–`540608`) | Canonical 8 Song District subdistricts (`name_th`, `name_en`, `postal_code`) used as standard dropdowns in `/admin` (`ADR-0009`). |
| `villages` | Song District Master (`5406`) | `code` (`5406xxxx`, 85 rows) | 85 villages mapped 1:1 to responsible `units.code` (`village_code_8digit`, `subdistrict_code`, `tambon`, `village_no`, `name_th`, `unit_code`, `is_primary_location`, `households`, `notes`, `active`). Drives `ELDERLY_WAIT` service-unit scoping and `/admin` area management (`ADR-0009`). |

---

## Legacy Sheet-to-Entity Mapping (v5.7.0 Parallel-Run GAS `@160` Baseline — 4 Fixed + 4 Per-Year Sheets)

All sheets live in the host Google Spreadsheet bound to the Apps Script project. Under [ADR-0006](docs/adr/0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md), the workbook uses **4 fixed operational sheets** plus **4 per-year data sheets** (un-suffixed for legacy baseline `2569`, `<BASE_SHEET>_<YEAR>` for all other fiscal years; all synced years retained permanently). Verified directly against `src/Config.gs`, `src/Sheet.gs`, `src/Excel.gs`, `src/ClientApi.gs`, `src/SyncApi.gs`, and `src/UserAuth.gs`.

| Sheet Name (Pattern) | Config Constant | Category | Primary Entity / Row Granularity | Key Columns / Schema | Writers | Readers | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `NCDS_DATA` (`2569`) / `NCDS_DATA_<YEAR>` | `CONFIG.NCDS_SHEET_NAME` + `getSheetNameForYear()` | Per-Year Data (`headerRows: 1`) | 1 row per **อสม.** (NCDs status) | Native 3doctor headers incl. `คำนำหน้า`, `ชื่อ-นามสกุล`, `ตำบล`, `สังกัดหน่วยบริการ`, 6 `NCDS_STATUSES` columns | `parseAndStore()` → `writeToSheet()` (`Excel.gs` / `Sheet.gs`) | `getNcdsJson()`, `getTambons()`, `getBudgetYearsInfo()`, `populateUserTambons()` | Also serves as the canonical district `ตำบล` roster for `getTambons()` (falls back to newest synced `NCDS_DATA*` sheet when a year lacks NCDS data). Legacy `unit_code` no longer injected. |
| `CARB_DATA` (`2569`) / `CARB_DATA_<YEAR>` | `CONFIG.CARB_SHEET_NAME` + `getSheetNameForYear()` | Per-Year Data (`headerRows: 1`) | 1 row per **อสม.** (CARB status) | Native 3doctor headers incl. `คำนำหน้า`, `ชื่อ-นามสกุล`, `ตำบล`, `สังกัดหน่วยบริการ`, `สถานะนับคาร์บตนเอง`, `สถานะนับคาร์บประชาชน` | `parseAndStore()` → `writeToSheet()` | `getCarbJson()`, `getBudgetYearsInfo()` | Dynamic `report_budget=<YEAR>` export. Legacy `unit_code` no longer injected. |
| `ELDERLY_WAIT` (`2569`) / `ELDERLY_WAIT_<YEAR>` | `CONFIG.ELDERLY_WAIT_SHEET` + `getSheetNameForYear()` | Per-Year Data (`headerRows: 1`, skips blank row 4) | 1 row per **elderly person awaiting screening** | Native 3doctor headers incl. `ลำดับ`, `เลขบัตรประชาชน`, `คำนำหน้า`, `ชื่อ-นามสกุล`, `อายุ (ปี)`, `บ้านเลขที่`, `หมู่ที่`, `ตำบล`, `อำเภอ`, `จังหวัด`, `อสม.รับผิดชอบ` | `parseAndStore()` → `writeToSheet()` | `getElderlyJson()` (via `buildResponse()`), `getBudgetYearsInfo()` | `ชื่อ-นามสกุล` and `อสม.รับผิดชอบ` masked server-side for non-`SUPER_ADMIN`. |
| `ELDERLY_OK` (`2569`) / `ELDERLY_OK_<YEAR>` | `CONFIG.ELDERLY_OK_SHEET` + `getSheetNameForYear()` | Per-Year Data (`headerRows: 2`, merges rows 3+4) | 1 row per **screened elderly person** | Native merged headers incl. `คำนำหน้า`, `ชื่อ-นามสกุล`, `วัน/เดือน/ปี(เกิด)`, `ตำบล`, `สรุปผล` (`ปกติ`/`เสี่ยง`), `ผู้คัดกรอง`, plus 9 dimension columns (`ผลการคัดกรอง_ด้านที่ 1`, `ด้านที่ 2`..`ด้านที่ 9`) | `parseAndStore()` → `writeToSheet()` | `getElderlyJson()` (aggregated via `aggregateScreened()`), `getElderlyScreened()` (paginated 50/page), `getBudgetYearsInfo()` | Large dataset; never returned unpaginated in `getElderlyJson()`. `parseAndStore()` auto-detects `headerRows = 2` for both `ELDERLY_OK` and `ELDERLY_OK_<YEAR>`. |
| `META` | `CONFIG.META_SHEET` | Fixed Operational Metadata | Key-value rows (`col A = key`, `col B = value`) | `<META_KEY>_lastStatus`, `<META_KEY>_lastRun` (`dd/MM/yyyy HH:mm:ss` Asia/Bangkok), `<META_KEY>_updatedAt` (`dd/MM/yyyy HH:mm`), where `<META_KEY>` is un-suffixed (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`) for `2569` and `<KEY>_<YEAR>` for other fiscal years | `updateMetaStatus()` (`Sheet.gs`) | `getMetaValue()`, `getLastUpdated()`, `buildResponse()`, `getElderlyJson()`, `getSyncStatus()`, `getBudgetYearsInfo()`, `checkModuleOk()` | `checkModuleOk()` checks whether `<META_KEY>_lastStatus` starts with `✅`. |
| `USERS` | `USER_SHEET` | Fixed AuthZ Directory | 1 row per authorized Google account | Header-aware read (`readUsers()`): `email`, `tambon` (comma-separated for multi-tambon, v5.5+), `role` (`SUPER_ADMIN`/`UNIT_ADMIN`/`STAFF`), `active` (bool, blank defaults `true`), plus legacy/admin columns `unit_code`, `added_at`, `notes` | Admin manual edit in Sheets; one-time `populateUserTambons()` (`Setup.gs`) | `lookupUserByEmail()` (`UserAuth.gs`) via `readUsers()` (`Sheet.gs`) | Emails normalized (`normalizeEmail`: lowercase, trim, strip Gmail `+tag`, `googlemail.com` → `gmail.com`, preserve dots). |
| `UNITS` | `UNIT_SHEET` | Fixed Reference Registry | 1 row per active **รพ.สต. / service unit** | Positional columns (`readUnits()`): `code` (col A, `getDisplayValues()` preserves leading zeros), `name` (col B), `tambon` (col C), `active` (col D, bool) | Admin manual edit in Sheets; `populateUserTambons()` fills `tambon` as metadata side effect | `getUnitsList()` (`UserAuth.gs`, cached 5 min under `unitsList`) via `readUnits()` (`Sheet.gs`) | Retained as unit metadata registry; active row scoping no longer joins through `UNITS`. |
| `AUDIT_LOG` | `AUDIT_SHEET` | Fixed Security & Operations Log | Append-only event row | `timestamp` (`yyyy-MM-dd HH:mm:ss` Asia/Bangkok), `email`, `scope` (`tambon` or `ALL`), `action`, `details` | `appendAudit()` (`Sheet.gs`, failure-tolerant — logs error without throwing) | Admin review in Google Sheets | Recorded actions in code: `LOGIN_SUCCESS`, `LOGIN_DENIED`, `VIEW_SYNC_STATUS` (`details = <year>`), `RUN_FETCH` (`details = <moduleKey> [<year>]`). |

---

## Retired / Deprecated Terms (`_Avoid_`)

| Deprecated / Incorrect Term | Canonical Replacement | Reason |
| --- | --- | --- |
| Hardcoded `2569` (`report_budget=2569`, `bgYear=2569`) / fixed 8-sheet limit | **ปีงบประมาณ (`budgetYear`)** + 4 fixed + 4 per-year sheets ([ADR-0006](docs/adr/0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md)) | Multi-year partitioning retains `2569` as zero-migration legacy baseline while dynamically syncing `2570+` with automatic Oct-1 rollover. |
| `ci_session`-only login / static CSRF token | **CodeIgniter 4 session (`3doctor_ci4_session`) + `GET /main/csrf/refresh` + `csrf_test_name` rotation** | Upstream `3doctor.hss.moph.go.th` upgraded to CodeIgniter 4 and rotates `csrf_cookie_name` on every POST. |
| `https://3doctor.pages.dev` | `https://3doctor-dashboard.pages.dev` | Outdated URL in older docs; confirmed Cloudflare Pages production domain is `3doctor-dashboard.pages.dev`. |
| `unit_code` scoping / `filterByUnits` / `injectUnit` | **Tambon Scoping** (`USERS.tambon` + `filterByTambon`) | Replaced in v5.5+; native `ตำบล` column removes unit mapping fragility. |
| GIS One Tap / GIS button login | **OAuth 2.0 + PKCE** (`startOAuth` → `/auth/callback` → `exchangeCode`) | GIS caused sticky cached-credential expiry loops; `verifyGoogleToken` remains only for backward compatibility. |
| Root `index.html` / `sync.html` | React SPA in `frontend/` (`/`, `/sync`) | Legacy v4.x HTML archived to `docs/archive/legacy-index.html`. |
| CSV export | Excel (`.xlsx`) export via SheetJS | Replaced CSV to ensure native UTF-8 Thai support and auto-sized columns without BOM hacks. |
| `.scratch/` local tracker | **GitHub Issues** (`9GotStory/3doctor-dashboard`) | GitHub Issues is the sole SSOT; no local markdown tracker fallback. |
| GAS `ANYONE_ANONYMOUS` / `CacheService` / `text/plain` POST / `?token=` handoff | **Single Worker with Static Assets + `HttpOnly` Cookie + D1** ([ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md)) | Upstream `uproxy-3` Geo-IP firewall blocks GAS; same-origin Hono Worker eliminates CORS/cold-start workarounds and strengthens session security. |
| Persisting plaintext `เลขบัตรประชาชน` in database | **Zero-Storage (`ELDERLY_WAIT`) / AES-256-GCM + HMAC (`personal_records`)** ([ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md), [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md)) | Plaintext Thai national IDs must never be stored in D1; `elderly_wait_records` stores none, while `personal_records` stores only AES-256-GCM ciphertext + masked display + HMAC blind index. |
