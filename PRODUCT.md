# Product Truth — 3Doctor Dashboard (As-Is Baseline)

> **Status:** As-Is Product Baseline extracted strictly from the live production system (`9GotStory/3doctor-dashboard`). Documents verified current behavior only — **no invented product requirements or unapproved scope**.

## 1. Purpose & Deployment Topology

**3Doctor Dashboard** serves **สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง, อำเภอสอง จังหวัดแพร่)** across **multiple Thai fiscal years (`ปีงบประมาณ พ.ศ.`, Oct 1 – Sep 30 in `Asia/Bangkok`)**. It automates data extraction from the Ministry of Public Health portal (`https://3doctor.hss.moph.go.th`, CodeIgniter 4 session + CSRF rotation), stores year-partitioned datasets in Google Sheets (retaining all synced historical years), and delivers a responsive, role-scoped analytics dashboard and admin sync console.

- **Frontend (SPA):** React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query v5 + Recharts 3 + SheetJS, hosted on Cloudflare Pages at **`https://3doctor-dashboard.pages.dev`** (project `3doctor-dashboard`).
- **Backend (JSON API & Sync Engine):** Modular Google Apps Script V8 (`src/*.gs`, 13 files) serving JSON via `doGet`/`doPost` (`Entry.gs`) and scheduled/manual multi-year Excel ingestion from `3doctor.hss.moph.go.th`.
- **Database:** **4 fixed operational sheets** (`META`, `USERS`, `UNITS`, `AUDIT_LOG`) + **4 per-year data sheets** (`NCDS_DATA`, `CARB_DATA`, `ELDERLY_WAIT`, `ELDERLY_OK` for legacy baseline `2569`; `<BASE_SHEET>_<YEAR>` for all other fiscal years) — see [ADR-0006](docs/adr/0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md) and [GLOSSARY.md](GLOSSARY.md).
- **Deployment Order:** Deploy GAS Backend (`./deploy.sh` / `./deploy.ps1`) **before** deploying Cloudflare Pages Frontend for cross-tier API changes.

---

## 2. User Roles & Capabilities

Authentication uses **Google OAuth 2.0 Authorization Code + PKCE (S256)** with CSRF `state` validation (`startOAuth` → Google consent with `openid email` scope → `/auth/callback` → `exchangeCode`). Authorized emails must exist in `USERS` with `active = true`. Sessions are UUID tokens stored server-side in `CacheService` with a **1-hour rolling TTL** (`SESSION_TTL_SEC = 3600`) and held client-side in `sessionStorage`.

| Role | UI Badge | Audience | Data Visibility | PDPA Name Masking | Sync Console (`/sync`) |
| --- | --- | --- | --- | --- | --- |
| `SUPER_ADMIN` | `Admin` | เจ้าหน้าที่ สสอ.สอง | All subdistricts (`ตำบล`) district-wide | **Unmasked** (full names + name search) | **Allowed** (`getSyncStatus`, `runFetch`) |
| `UNIT_ADMIN` | `หัวหน้า` | หัวหน้า รพ.สต. | Assigned `ตำบล` only (`USERS.tambon`) | **Masked server-side** + `PDPA` header badge | Denied (`unauthorized`) |
| `STAFF` | `เจ้าหน้าที่` | เจ้าหน้าที่ รพ.สต. / อสม. | Assigned `ตำบล` only (`USERS.tambon`) | **Masked server-side** + `PDPA` header badge | Denied (`unauthorized`) |

---

## 3. Core Product Modules

All three dashboard tabs share a **Global Filter Bar (`GlobalFilterBar`)** combining:
- **Fiscal Year Selector (`เลือกปีงบประมาณ`):** Backed by `getBudgetYears`, displaying all fiscal years with data (`availableYears`) plus `currentBudgetYear`, defaulting to `defaultBudgetYear` (`currentBudgetYear` once synced; otherwise newest synced year), and dynamically updating the page header (`อำเภอสอง จังหวัดแพร่ • ปีงบประมาณ {budgetYear}`) and all module queries.
- **Global Tambon Multi-Select (`TambonMultiSelect`):** Backed by year-aware `getTambons(budgetYear)` (with fallback to the newest synced `NCDS_DATA*` sheet when a year lacks NCDS rows yet), allowing single- or multi-subdistrict filtering within the user's permitted scope, plus side-by-side comparison charts when 2 or more `ตำบล` are selected.

All client-side Excel exports include the active fiscal year in the filename (`<module>_<budgetYear>_YYYY-MM-DD.xlsx`).

### 3.1 `5 บทบาท NCDs` (`NCDS_DATA` / `NCDS_DATA_<YEAR>`)
- **KPI Grid:** 6 completion KPI cards covering self-screening (`คัดกรองตนเอง`) + 5 NCDs volunteer roles (`คัดกรองปชช.`, `ให้คำแนะนำ`, `สร้าง อสค.`, `เยี่ยมบ้าน`, `รณรงค์ NCDs`) with pass/pending counts and percentages.
- **Charts & Heatmaps:** Role completion bar chart (`NcdsStatusChart`), service-unit performance executive heatmap (`NcdsUnitPerformanceChart`, grouped by `สังกัดหน่วยบริการ`, sorted low-to-high average coverage for visual inspection with no pass/fail grade), and multi-tambon comparison chart (`NcdsComparisonChart`, shown when ≥ 2 tambons selected).
- **Table & Export:** Search, status filter (`ทุกสถานะ` / `ครบทุกบทบาท` / `มีรอดำเนินการ`), Thai-locale sorting (`ชื่อ-นามสกุล`, `ตำบล`), 50-row pagination (`MobileCardList` on `<768px`), and client-side `.xlsx` export (`ncds_<budgetYear>_YYYY-MM-DD.xlsx`) via lazy-loaded SheetJS.

### 3.2 `นับคาร์บ` (`CARB_DATA` / `CARB_DATA_<YEAR>`)
- **KPI Grid:** 2 completion KPI cards (`นับคาร์บตนเอง`, `นับคาร์บประชาชน`).
- **Charts & Heatmaps:** Status bar chart (`CarbStatusChart`), service-unit performance executive heatmap (`CarbUnitPerformanceChart`), and multi-tambon comparison chart (`CarbComparisonChart`, when ≥ 2 tambons selected).
- **Table & Export:** Search, status filter, Thai-locale sorting, 50-row pagination (`MobileCardList` on `<768px`), and `.xlsx` export (`carb_<budgetYear>_YYYY-MM-DD.xlsx`).

### 3.3 `คัดกรองผู้สูงอายุ` (`ELDERLY_WAIT*` + `ELDERLY_OK*`)
- **ภาพรวม (Overview):** 4 KPI cards (`คัดกรองแล้ว`, `รอคัดกรอง`, `ผลปกติ`, `ผลเสี่ยง`), result distribution donut chart (`ElderlyResultChart`), per-tambon stacked bar chart (`ElderlyTambonChart`), and 9-dimension risk bar chart (`ElderlyDimChart`, sorted highest risk first with `%` / `จำนวน` toggle).
- **รอคัดกรอง (Waiting List):** Client-side search, sort, sticky name-column (`ชื่อ-นามสกุล`) horizontal-scroll table (50/page), and `.xlsx` export (`elderly_wait_<budgetYear>_YYYY-MM-DD.xlsx`).
- **คัดกรองแล้ว (Screened List):** Server-paginated (`getElderlyScreened`, 50/page, year-aware) sticky name-column (`ชื่อ-นามสกุล`) table with server-side `ปกติ`/`เสี่ยง` filter, Buddhist Era (`พ.ศ.`) birth year display (`formatBirthYear`), in-page search, and multi-page `.xlsx` export (`elderly_screened_<budgetYear>_YYYY-MM-DD.xlsx`).

### 3.4 Sync Console (`/sync`, `SUPER_ADMIN` only)
- **Fiscal Year Selector & Auto-Sync Banner:** Defaults to `currentBudgetYear`, offers all `availableYears` plus 2 prior backfill years (`SYNC_BACKFILL_YEARS = 2`), and displays the automatic Oct-1 Auto-Sync target year banner alongside a manual-year indicator when syncing another year.
- **Manual Sync Triggers:** Run `NCDS`, `CARB`, `ELDERLY`, or `ALL` for the chosen `budgetYear` via `runFetch(moduleKey, budgetYear)` protected by `LockService` (`30s` wait timeout), executing the CodeIgniter 4 login (`3doctor_ci4_session`) + `GET /main/csrf/refresh` + `csrf_test_name` rotation pipeline.
- **Observability:** Year-specific 4-module `META` status cards (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`), live elapsed timer, Sonner toast notifications, and color-coded animated `Terminal` log output (including PII-masked login/CSRF/export failure diagnostics). Invalidates all TanStack Query keys on completion.
- **Automated Sync (Oct-1 Rollover):** Time-based GAS trigger runs `fetchAll()` every 6 hours, automatically targeting `getCurrentBudgetYear()` (rolling over every Oct 1 in `Asia/Bangkok`), resetting prior `RETRY_COUNT` lockouts on fresh scheduled runs, tracking `RETRY_BUDGET_YEAR` for failed-module retries (`retryFetch()`, 10-minute delay, max 5 attempts), and always invalidating cache via `CACHE_VER`.

---

## 4. Data Scoping, Privacy & Audit Guarantees

- **Strict Fiscal Year Validation (Fail-Closed):** Every `budgetYear` parameter passes `normalizeBudgetYear()` (strict 4-digit integer `2565..2650`), rejecting malformed or sheet-name injection values before any Sheet or `META` lookup.
- **Tambon Scoping (Fail-Closed):** Every data endpoint computes scope via `computeUserScope(user)` and filters rows by native `ตำบล` via `filterByTambon()`. Non-admin users without a `tambon` value receive sentinel `['__NO_TAMBON__']` (0 rows returned — zero district-wide leak).
- **Server-Side PDPA Masking:** For non-`SUPER_ADMIN` roles, `maskName()` masks exact whitelisted columns (`ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, `อสม.รับผิดชอบ`) before JSON serialization; `คำนำหน้า` remains unmasked for readability. Search placeholders adapt to omit name search for non-admins.
- **Year- & Role-Isolated Caching:** Scoped GAS `CacheService` keys include `CACHE_VER`, `budgetYear`, `scopeHash`, and `user.role` (preventing cross-year and cross-role cache collisions); fiscal year discovery is cached under `budgetYears_v<CACHE_VER>`.
- **Log Hygiene & Audit Trail:** `maskPII()` redacts 13-digit Thai PIDs, phone numbers, and personal name fields from server logs and Sync Console diagnostics. `AUDIT_LOG` records `LOGIN_SUCCESS`, `LOGIN_DENIED`, `VIEW_SYNC_STATUS` (`budgetYear`), and `RUN_FETCH` (`moduleKey [budgetYear]`).

---

## 5. Explicit Non-Goals (As-Is Boundaries)

- **Read-Only Presentation of 3doctor Data:** The dashboard never writes back to `3doctor.hss.moph.go.th` or edits clinical records.
- **No In-App User/Unit Management UI:** Authorized accounts (`USERS`) and service unit metadata (`UNITS`) are administered directly in Google Sheets (and Google Cloud OAuth Test Users while in Testing mode).
- **No Unapproved UI Redesign or Feature Expansion:** Visual changes require explicit PO approval per [DESIGN.md](DESIGN.md) and [docs/agent-workflow.md](docs/agent-workflow.md).
- **No Automated Production Deployments in CI:** Backend (`clasp`) and production infrastructure changes remain manual, gated operations; GitHub Actions is strictly quality-only.
