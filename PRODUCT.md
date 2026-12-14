# Product Truth — 3Doctor Dashboard (As-Is Baseline)

> **Status:** As-Is Product Baseline extracted strictly from the live production system (`9GotStory/3doctor-dashboard`). Documents verified current behavior only — **no invented product requirements or unapproved scope**.

## 1. Purpose & Deployment Topology

**3Doctor Dashboard** serves **สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง, อำเภอสอง จังหวัดแพร่)** for fiscal year **2569** (`report_budget=2569` / `bgYear=2569`). It automates data extraction from the Ministry of Public Health portal (`https://3doctor.hss.moph.go.th`), stores normalized datasets in an 8-sheet Google Spreadsheet, and delivers a responsive, role-scoped analytics dashboard and admin sync console.

- **Frontend (SPA):** React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query v5 + Recharts 3 + SheetJS, hosted on Cloudflare Pages at **`https://3doctor-dashboard.pages.dev`** (project `3doctor-dashboard`).
- **Backend (JSON API & Sync Engine):** Modular Google Apps Script V8 (`src/*.gs`, 13 files) serving JSON via `doGet`/`doPost` (`Entry.gs`) and scheduled/manual Excel ingestion from `3doctor.hss.moph.go.th`.
- **Database:** 8 Google Sheets (`NCDS_DATA`, `CARB_DATA`, `ELDERLY_WAIT`, `ELDERLY_OK`, `META`, `USERS`, `UNITS`, `AUDIT_LOG`) — see [GLOSSARY.md](GLOSSARY.md) for full Sheet-to-Entity mapping.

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

All three dashboard tabs share a **Global Tambon Multi-Select Filter Bar** (`TambonMultiSelect`, backed by `getTambons`) allowing single- or multi-subdistrict filtering within the user's permitted scope, plus side-by-side comparison charts when 2 or more `ตำบล` are selected.

### 3.1 `5 บทบาท NCDs` (`NCDS_DATA`)
- **KPI Grid:** 6 completion KPI cards covering self-screening (`คัดกรองตนเอง`) + 5 NCDs volunteer roles (`คัดกรองปชช.`, `ให้คำแนะนำ`, `สร้าง อสค.`, `เยี่ยมบ้าน`, `รณรงค์ NCDs`) with pass/pending counts and percentages.
- **Charts & Heatmaps:** Role completion bar chart (`NcdsStatusChart`), service-unit performance executive heatmap (`NcdsUnitPerformanceChart`, grouped by `สังกัดหน่วยบริการ`, sorted low-to-high average coverage for visual inspection with no pass/fail grade), and multi-tambon comparison chart (`NcdsComparisonChart`, shown when ≥ 2 tambons selected).
- **Table & Export:** Search, status filter (`ทุกสถานะ` / `ครบทุกบทบาท` / `มีรอดำเนินการ`), Thai-locale sorting (`ชื่อ-นามสกุล`, `ตำบล`), 50-row pagination (`MobileCardList` on `<768px`), and client-side `.xlsx` export via lazy-loaded SheetJS.

### 3.2 `นับคาร์บ` (`CARB_DATA`)
- **KPI Grid:** 2 completion KPI cards (`นับคาร์บตนเอง`, `นับคาร์บประชาชน`).
- **Charts & Heatmaps:** Status bar chart (`CarbStatusChart`), service-unit performance executive heatmap (`CarbUnitPerformanceChart`), and multi-tambon comparison chart (`CarbComparisonChart`, when ≥ 2 tambons selected).
- **Table & Export:** Search, status filter, Thai-locale sorting, 50-row pagination (`MobileCardList` on `<768px`), and `.xlsx` export.

### 3.3 `คัดกรองผู้สูงอายุ` (`ELDERLY_WAIT` + `ELDERLY_OK`)
- **ภาพรวม (Overview):** 4 KPI cards (`คัดกรองแล้ว`, `รอคัดกรอง`, `ผลปกติ`, `ผลเสี่ยง`), result distribution donut chart (`ElderlyResultChart`), per-tambon stacked bar chart (`ElderlyTambonChart`), and 9-dimension risk bar chart (`ElderlyDimChart`, sorted highest risk first with `%` / `จำนวน` toggle).
- **รอคัดกรอง (Waiting List):** Client-side search, sort, sticky name-column (`ชื่อ-นามสกุล`) horizontal-scroll table (50/page), and `.xlsx` export.
- **คัดกรองแล้ว (Screened List):** Server-paginated (`getElderlyScreened`, 50/page) sticky name-column (`ชื่อ-นามสกุล`) table with server-side `ปกติ`/`เสี่ยง` filter, Buddhist Era (`พ.ศ.`) birth year display (`formatBirthYear`), in-page search, and multi-page `.xlsx` export.

### 3.4 Sync Console (`/sync`, `SUPER_ADMIN` only)
- **Manual Sync Triggers:** Run `NCDS`, `CARB`, `ELDERLY`, or `ALL` on demand via `runFetch` protected by `LockService` (`30s` wait timeout).
- **Observability:** 4-module `META` status cards (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`), live elapsed timer, Sonner toast notifications, and color-coded animated `Terminal` log output.
- **Automated Sync:** Time-based GAS trigger runs `fetchAll()` every 6 hours with automatic failed-module retry (`retryFetch()`, 10-minute delay, max 5 attempts) and cache version invalidation (`CACHE_VER`).

---

## 4. Data Scoping, Privacy & Audit Guarantees

- **Tambon Scoping (Fail-Closed):** Every data endpoint computes scope via `computeUserScope(user)` and filters rows by native `ตำบล` via `filterByTambon()`. Non-admin users without a `tambon` value receive sentinel `['__NO_TAMBON__']` (0 rows returned — zero district-wide leak).
- **Server-Side PDPA Masking:** For non-`SUPER_ADMIN` roles, `maskName()` masks exact whitelisted columns (`ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, `อสม.รับผิดชอบ`) before JSON serialization; `คำนำหน้า` remains unmasked for readability. Search placeholders adapt to omit name search for non-admins.
- **Role-Isolated Caching:** GAS `CacheService` keys include `CACHE_VER`, `scopeHash`, and `user.role`, preventing cross-role cache collisions.
- **Log Hygiene & Audit Trail:** `maskPII()` redacts 13-digit Thai PIDs, phone numbers, and personal name fields from logs. `AUDIT_LOG` records `LOGIN_SUCCESS`, `LOGIN_DENIED`, `VIEW_SYNC_STATUS`, and `RUN_FETCH`.

---

## 5. Explicit Non-Goals (As-Is Boundaries)

- **Read-Only Presentation of 3doctor Data:** The dashboard never writes back to `3doctor.hss.moph.go.th` or edits clinical records.
- **No In-App User/Unit Management UI:** Authorized accounts (`USERS`) and service unit metadata (`UNITS`) are administered directly in Google Sheets (and Google Cloud OAuth Test Users while in Testing mode).
- **No Unapproved UI Redesign or Feature Expansion:** Visual changes require explicit PO approval per [DESIGN.md](DESIGN.md) and [docs/agent-workflow.md](docs/agent-workflow.md).
- **No Automated Production Deployments in CI:** Backend (`clasp`) and production infrastructure changes remain manual, gated operations; GitHub Actions is strictly quality-only.
