# Domain Glossary — 3Doctor Dashboard (สสอ.สอง)

Canonical domain vocabulary and Sheet-to-Entity mapping for **`9GotStory/3doctor-dashboard`** (สำนักงานสาธารณสุขอำเภอสอง, อำเภอสอง จังหวัดแพร่). Extracted strictly from the live codebase (`src/*.gs` and `frontend/src/*`) as an **As-Is** single-context glossary.

Use the exact terms below in specs, issues, ADRs, tests, and code reviews, and avoid synonyms listed under **_Avoid_**. See [docs/agents/domain.md](docs/agents/domain.md) for usage rules.

---

## Core Domain Terms

### Organization & Service Units

- **สสอ.** *(สำนักงานสาธารณสุขอำเภอ — District Public Health Office)*
  District-level health administration office. In this project, specifically **สสอ.สอง** (อำเภอสอง จังหวัดแพร่, province code `54-แพร่`, district code `5406-สอง`). Staff at สสอ.สอง operate the dashboard with `SUPER_ADMIN` access. Formatted as `สสอ.` by `formatUnitName()` (`frontend/src/lib/unit.ts`).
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
  Native Thai administrative subdistrict column (`ตำบล`) present directly in all four 3doctor export sheets (`NCDS_DATA`, `CARB_DATA`, `ELDERLY_WAIT`, `ELDERLY_OK`). Since v5.5+, `ตำบล` is the **canonical row-level access-scoping key** (`USERS.tambon` → `computeUserScope()` → `filterByTambon()`) and the global multi-select filter dimension in the dashboard UI (`TambonMultiSelect`, `getTambons`).
  - _Avoid_: `unit_code` (legacy v5.3–v5.4 injected column — **never** use `unit_code` for active access scoping; `UNIT_CODE_COL` in `Config.gs` and `unit_code` in `USERS`/`Setup.gs` exist only for backward compatibility and one-time `populateUserTambons()` migration), `zone`, `area`, `sub-area`.

---

### Dashboard Modules & Clinical Concepts

- **5 บทบาท NCDs** *(NCDs Module — ต่อสู้โรค NCDs)*
  Dashboard module (`NCDS`, sheet `NCDS_DATA`, endpoint `getNcdsJson`, export `export-osm-ncds`) tracking non-communicable disease volunteer activities for fiscal year `2569` (`report_budget=2569`). Tracks **6 status columns** per อสม. (`NCDS_STATUSES` in `frontend/src/features/ncds/types.ts`):
  1. `สถานะการคัดกรองตนเอง` (`คัดกรองตนเอง` — self-screening)
  2. `สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป` (`คัดกรองปชช.` — screening citizens aged 35+)
  3. `สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ` (`ให้คำแนะนำ` — 3อ 2ส behavioral guidance)
  4. `สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)` (`สร้าง อสค.` — Family Health Volunteer setup)
  5. `สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่` (`เยี่ยมบ้าน` — home visits with staff)
  6. `สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน` (`รณรงค์ NCDs` — community campaign participation)
  A status value is treated as complete (`isStatusDone`) when it starts with `ดำเนินการสำเร็จ` (including `(N คน)` counts) or equals `ผ่าน` / `done` / `true` / `1`.
  - _Avoid_: `NCD` (singular, when referring to the `NCDS` module), `chronic disease module`, assuming only 5 columns exist (self-screening + 5 roles = 6 tracked columns).

- **นับคาร์บ (CARB)** *(ชวนนับคาร์บ — Carbohydrate Counting Module)*
  Dashboard module (`CARB`, sheet `CARB_DATA`, endpoint `getCarbJson`, export `export-carb-health`) tracking carbohydrate-counting health promotion activities across **2 status columns** per อสม. (`CARB_STATUSES` in `frontend/src/features/carb/types.ts`):
  1. `สถานะนับคาร์บตนเอง` (`นับคาร์บตนเอง` — self carb counting)
  2. `สถานะนับคาร์บประชาชน` (`นับคาร์บประชาชน` — helping citizens count carbs)
  - _Avoid_: `nutrition`, `diet`, `keto`, `carb tracker`.

- **คัดกรองผู้สูงอายุ 9 ด้าน** *(Elderly 9-Dimension Screening Module)*
  Dashboard module (`ELDERLY`, split into two sheets/exports for `bgYear=2569`: `ELDERLY_WAIT` via `export-elderly-wait` and `ELDERLY_OK` via `export-elderly-success`). Served via two endpoints:
  - `getElderlyJson(token, tambon)` — returns `wait` records, pre-aggregated `screened.summary` (`normal`, `risk`, per-`tambons`, and `dimCounts` across 9 dimensions matched by `ผลการคัดกรอง_ด้านที่ 1` or `/^ด้านที่\s*\d+$/`), and unfiltered `allTambons`.
  - `getElderlyScreened(token, page, tambon, resultFilter)` — server-paginated (`PAGE_SIZE = 50`) screened list with `ปกติ` (normal) / `เสี่ยง` (at-risk) filter and Buddhist Era (`พ.ศ.`) birth year conversion via `formatBirthYear()`.
  - _Avoid_: `senior module`, `geriatric`, `10 dimensions`, loading all `ELDERLY_OK` rows into a single unpaginated JSON payload.

---

### Access Control, Privacy & Operations

- **RBAC Roles** *(Three-Tier Role-Based Access Control)*
  Frozen role enum `ROLES` and numeric hierarchy `ROLE_RANK` in `src/Config.gs`, enforced by `hasRole()` and `requireAuth()` in `src/UserAuth.gs`:
  - `SUPER_ADMIN` (rank `3`, UI badge `Admin`) — สสอ.สอง administrators; unrestricted district-wide view (`scope = []`), unmasked names, exclusive access to Sync Console (`getSyncStatus`, `runFetch`).
  - `UNIT_ADMIN` (rank `2`, UI badge `หัวหน้า`) — รพ.สต. unit heads; Tambon-scoped data view and server-side PDPA name masking.
  - `STAFF` (rank `1`, UI badge `เจ้าหน้าที่`) — รพ.สต. / อสม. staff; same runtime scope and masking as `UNIT_ADMIN`, reserved as a distinct role tier for auditing and future permission refinement.
  - _Avoid_: `ADMIN`, `USER`, `VIEWER`, `MANAGER`, `OWNER` (use exact enum names `SUPER_ADMIN`, `UNIT_ADMIN`, `STAFF`).

- **Tambon Scoping** *(Row-Level Access Scoping)*
  Server-side data isolation enforced on every dashboard endpoint (`getNcdsJson`, `getCarbJson`, `getElderlyJson`, `getElderlyScreened`, `getTambons`). `computeUserScope(user)` returns `[]` for `SUPER_ADMIN`, splits comma-separated `user.tambon` for `UNIT_ADMIN`/`STAFF`, and returns the **fail-closed sentinel** `['__NO_TAMBON__']` when a non-admin has no `tambon` configured (preventing accidental district-wide exposure). `filterByTambon(rows, headers, visibleTambons)` filters sheet rows against the native `ตำบล` column.
  - _Avoid_: `unit_code scoping`, `filterByUnits`, `injectUnit` (all retired in v5.5+ in favor of Tambon Scoping), client-only filtering (scoping is always enforced server-side first; the UI `TambonMultiSelect` only narrows within the user's already-scoped data).

- **PDPA Name Masking** *(Server-Side Personal Data Masking)*
  In-transit and display privacy control complying with Thailand's Personal Data Protection Act (PDPA):
  - **`maskName(name)`** (`src/Utils.gs`): length-based adaptive masking applied per whitespace-separated word (`len === 1` unchanged; `len 2–3` keeps 1 char + `*`; `len 4–6` keeps 2 chars + `**`; `len 7+` keeps 3 chars + `(len - 3)` stars).
  - Applied **server-side** in `ClientApi.gs` whenever `user.role !== ROLES.SUPER_ADMIN` across the exact whitelisted columns `ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, and `อสม.รับผิดชอบ` (while keeping `คำนำหน้า` unmasked for readability).
  - Cache isolation: `CacheService` keys for `getElderlyJson`, `getElderlyScreened`, and `getTambons` include `CACHE_VER`, `scopeHash`, and `user.role` to prevent unmasked `SUPER_ADMIN` payloads from leaking to non-admin roles.
  - **`maskPII(text)`** (`src/Utils.gs`): defense-in-depth log redaction utility scrubbing 13-digit Thai national IDs (plain or dashed), Thai mobile numbers (`06`/`08`/`09`, `+66`), and sensitive JSON keys (`tel`, `phone`, `mobile`, `ชื่อ-นามสกุล`, `fullName`, `name`, `เลขบัตรประชาชน`, `idCard`, `pid`).
  - _Avoid_: client-side-only masking, wildcard substring header matching (`indexOf('ชื่อ')`), logging raw citizen PII/PIDs.

- **Sync Console**
  `SUPER_ADMIN`-only administrative view at route `/sync` (`frontend/src/pages/sync-console-page.tsx`, dark surface) backed by `src/SyncApi.gs` (`getSyncStatus`, `runFetch`) and `src/Fetch.gs` (`fetchAll`, `retryFetch`). Logs in once to `3doctor.hss.moph.go.th` using `ScriptProperties` credentials (`LOGIN_PID`, `LOGIN_PASSWORD`), acquires `LockService.getScriptLock()` (`LOCK_TIMEOUT_MS = 30000`), fetches module Excel exports via 2-step POST+GET (`src/Excel.gs`), converts them via Google Drive API v3 multipart upload into temporary Spreadsheets, writes rows into target sheets, deletes temp files, updates `META`, and bumps `CACHE_VER` (`invalidateElderlyCache()`). Supports module keys `NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`, `ELDERLY`, `ALL`.
  - _Avoid_: `sync.html` (legacy retired HTML file), `admin panel` (when referring specifically to the Sync Console), `cron` (GAS uses `ScriptApp` time-based triggers).

- **Verification Gate**
  The required offline quality checks that must pass before committing or deploying. Under the **Staged Verification Rule** (`AGENTS.md`):
  - **Current (T1–T2):** `cd frontend && npm run lint && npx tsc -b --noEmit && npm run test`, `gitleaks dir . --redact=100`, and offline `clasp status --json` (manifest check when root/GAS files change).
  - **Planned (T3 `#5`):** unified root `npm run verify` adding the Node VM GAS test harness and manifest verification.
  - _Avoid_: enforcing `npm run verify` before T3 (`#5`) creates it, or using `clasp run runAllTests` / live GAS calls as an offline gate.

---

## Sheet-to-Entity Mapping (8 Google Sheets)

All 8 sheets live in the host Google Spreadsheet bound to the Apps Script project. Verified directly against `src/Config.gs`, `src/Sheet.gs`, `src/Excel.gs`, `src/ClientApi.gs`, and `src/UserAuth.gs`.

| Sheet Name | Config Constant | Category | Primary Entity / Row Granularity | Key Columns / Schema | Writers | Readers | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `NCDS_DATA` | `CONFIG.NCDS_SHEET_NAME` | Data (`headerRows: 1`) | 1 row per **อสม.** (NCDs status) | Native 3doctor headers incl. `คำนำหน้า`, `ชื่อ-นามสกุล`, `ตำบล`, `สังกัดหน่วยบริการ`, 6 `NCDS_STATUSES` columns | `parseAndStore()` → `writeToSheet()` (`Excel.gs` / `Sheet.gs`) | `getNcdsJson()`, `getTambons()`, `populateUserTambons()` | Also serves as the canonical district `ตำบล` roster for `getTambons()`. Legacy `unit_code` no longer injected. |
| `CARB_DATA` | `CONFIG.CARB_SHEET_NAME` | Data (`headerRows: 1`) | 1 row per **อสม.** (CARB status) | Native 3doctor headers incl. `คำนำหน้า`, `ชื่อ-นามสกุล`, `ตำบล`, `สังกัดหน่วยบริการ`, `สถานะนับคาร์บตนเอง`, `สถานะนับคาร์บประชาชน` | `parseAndStore()` → `writeToSheet()` | `getCarbJson()` | Legacy `unit_code` no longer injected. |
| `ELDERLY_WAIT` | `CONFIG.ELDERLY_WAIT_SHEET` | Data (`headerRows: 1`, skips blank row 4) | 1 row per **elderly person awaiting screening** | Native 3doctor headers incl. `ลำดับ`, `เลขบัตรประชาชน`, `คำนำหน้า`, `ชื่อ-นามสกุล`, `อายุ (ปี)`, `บ้านเลขที่`, `หมู่ที่`, `ตำบล`, `อำเภอ`, `จังหวัด`, `อสม.รับผิดชอบ` | `parseAndStore()` → `writeToSheet()` | `getElderlyJson()` (via `buildResponse()`) | `ชื่อ-นามสกุล` and `อสม.รับผิดชอบ` masked server-side for non-`SUPER_ADMIN`. |
| `ELDERLY_OK` | `CONFIG.ELDERLY_OK_SHEET` | Data (`headerRows: 2`, merges rows 3+4) | 1 row per **screened elderly person** | Native merged headers incl. `คำนำหน้า`, `ชื่อ-นามสกุล`, `วัน/เดือน/ปี(เกิด)`, `ตำบล`, `สรุปผล` (`ปกติ`/`เสี่ยง`), `ผู้คัดกรอง`, plus 9 dimension columns (`ผลการคัดกรอง_ด้านที่ 1`, `ด้านที่ 2`..`ด้านที่ 9`) | `parseAndStore()` → `writeToSheet()` | `getElderlyJson()` (aggregated via `aggregateScreened()`), `getElderlyScreened()` (paginated 50/page) | Large dataset; never returned unpaginated in `getElderlyJson()`. |
| `META` | `CONFIG.META_SHEET` | Operational Metadata | Key-value rows (`col A = key`, `col B = value`) | `<KEY>_lastStatus`, `<KEY>_lastRun` (`dd/MM/yyyy HH:mm:ss` Asia/Bangkok), `<KEY>_updatedAt` (`dd/MM/yyyy HH:mm`) for keys `NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK` | `updateMetaStatus()` (`Sheet.gs`) | `getMetaValue()`, `getLastUpdated()`, `buildResponse()`, `getElderlyJson()`, `getSyncStatus()`, `checkModuleOk()` | `checkModuleOk()` checks whether `<KEY>_lastStatus` starts with `✅`. |
| `USERS` | `USER_SHEET` | AuthZ Directory | 1 row per authorized Google account | Header-aware read (`readUsers()`): `email`, `tambon` (comma-separated for multi-tambon, v5.5+), `role` (`SUPER_ADMIN`/`UNIT_ADMIN`/`STAFF`), `active` (bool, blank defaults `true`), plus legacy/admin columns `unit_code`, `added_at`, `notes` | Admin manual edit in Sheets; one-time `populateUserTambons()` (`Setup.gs`) | `lookupUserByEmail()` (`UserAuth.gs`) via `readUsers()` (`Sheet.gs`) | Emails normalized (`normalizeEmail`: lowercase, trim, strip Gmail `+tag`, `googlemail.com` → `gmail.com`, preserve dots). |
| `UNITS` | `UNIT_SHEET` | Reference Registry | 1 row per active **รพ.สต. / service unit** | Positional columns (`readUnits()`): `code` (col A, `getDisplayValues()` preserves leading zeros), `name` (col B), `tambon` (col C), `active` (col D, bool) | Admin manual edit in Sheets; `populateUserTambons()` fills `tambon` as metadata side effect | `getUnitsList()` (`UserAuth.gs`, cached 5 min under `unitsList`) via `readUnits()` (`Sheet.gs`) | Retained as unit metadata registry; active row scoping no longer joins through `UNITS`. |
| `AUDIT_LOG` | `AUDIT_SHEET` | Security & Operations Log | Append-only event row | `timestamp` (`yyyy-MM-dd HH:mm:ss` Asia/Bangkok), `email`, `scope` (`tambon` or `ALL`), `action`, `details` | `appendAudit()` (`Sheet.gs`, failure-tolerant — logs error without throwing) | Admin review in Google Sheets | Recorded actions in code: `LOGIN_SUCCESS`, `LOGIN_DENIED`, `VIEW_SYNC_STATUS`, `RUN_FETCH`. |

---

## Retired / Deprecated Terms (`_Avoid_`)

| Deprecated / Incorrect Term | Canonical Replacement | Reason |
| --- | --- | --- |
| `https://3doctor.pages.dev` | `https://3doctor-dashboard.pages.dev` | Outdated URL in older docs; confirmed Cloudflare Pages production domain is `3doctor-dashboard.pages.dev`. |
| `unit_code` scoping / `filterByUnits` / `injectUnit` | **Tambon Scoping** (`USERS.tambon` + `filterByTambon`) | Replaced in v5.5+; native `ตำบล` column removes unit mapping fragility. |
| GIS One Tap / GIS button login | **OAuth 2.0 + PKCE** (`startOAuth` → `/auth/callback` → `exchangeCode`) | GIS caused sticky cached-credential expiry loops; `verifyGoogleToken` remains only for backward compatibility. |
| Root `index.html` / `sync.html` | React SPA in `frontend/` (`/`, `/sync`) | Legacy v4.x HTML archived to `docs/archive/legacy-index.html`. |
| CSV export | Excel (`.xlsx`) export via SheetJS | Replaced CSV to ensure native UTF-8 Thai support and auto-sized columns without BOM hacks. |
| `.scratch/` local tracker | **GitHub Issues** (`9GotStory/3doctor-dashboard`) | GitHub Issues is the sole SSOT; no local markdown tracker fallback. |
