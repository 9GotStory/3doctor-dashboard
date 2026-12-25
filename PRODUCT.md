# Product Truth — 3Doctor Dashboard (v6.x Baseline)

> **Status:** Verified Product Baseline for **`9GotStory/3doctor-dashboard`** (`v6.x`, [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md) – [ADR-0013](docs/adr/0013-personal-analytics-and-elderly-unit-resolution.md)). Documents verified implemented behavior only — **no invented product requirements or unapproved UI redesign**.

## 1. Purpose & Deployment Topology

**3Doctor Dashboard** serves **สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง, อำเภอสอง จังหวัดแพร่)** across **multiple Thai fiscal years (`ปีงบประมาณ พ.ศ.`, Oct 1 – Sep 30 in `Asia/Bangkok`)**. It extracts multi-module volunteer and elderly screening exports from the Ministry of Public Health portal (`https://3doctor.hss.moph.go.th`, CodeIgniter 4 session + CSRF rotation), persists year-partitioned datasets in Cloudflare D1 (retaining all synced historical years permanently including `2569`), and delivers a responsive, role-scoped analytics dashboard and admin Sync Console from a single Cloudflare Worker.

- **Single Worker + Static Assets (`wrangler.jsonc`):**
  - **Client SPA (`src/client/`):** React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query v5 + React Router v8 + Recharts 3 + lazy-loaded SheetJS, served as Static Assets (`not_found_handling: "single-page-application"`).
  - **API Backend (`src/worker/`):** Hono 5 + Zod v4 JSON API mounted under `/api/*` (`assets.run_worker_first: ["/api/*"]`), sharing isomorphic domain/schema modules in `src/shared/`.
- **Database (`migrations/0001_init.sql` – `migrations/0009_snapshot_item_counts.sql`):** **17 Cloudflare D1 tables** — 8 operational tables (`users`, `units` with `hospcode9`/`service_type`/`subdistrict_code`, `audit_log`, `oauth_states`, `sessions`, `sync_runs`, `sync_meta`, `moph_upstream_session`) + 2 Song District area master tables (`subdistricts`, `villages`) + 4 year- and run-partitioned `WITHOUT ROWID` dataset tables (`ncds_records`, `carb_records`, `elderly_wait_records`, `elderly_ok_records`, each with `unit_code` and Paid D1 composite read index `idx_*_run_unit_tambon`) + 1 daily aggregate snapshot table (`unit_progress_snapshots`, `WITHOUT ROWID`, zero PII) + 2 non-fiscal-year Master Personal Registry tables (`personal_records`, `personal_sync_meta`).
- **Rollback Baseline:** Legacy GAS `@160` (`gas-deployed/v5.7.0`) + `https://3doctor-dashboard.pages.dev` remain untouched in read-only parallel-run mode for 7 days after Production cutover.

---

## 2. User Roles & Capabilities

Authentication uses **same-origin Google OAuth 2.0 Authorization Code + PKCE (S256)** with single-use CSRF `state` stored in D1 `oauth_states` (`POST /api/auth/start` → Google consent with `openid email` → `/auth/callback` → `POST /api/auth/exchange`). Authorized emails must exist in D1 `users` with `active = 1`.

- **Session Security:** Opaque 256-bit random session tokens are stored in `HttpOnly; Secure; SameSite=Lax` cookies (`__Host-3doctor_session` on HTTPS/non-local; `3doctor_session` on local HTTP) and persisted as **SHA-256 hex digests** (`token_hash`) in D1 `sessions` with a **1-hour rolling TTL** (`SESSION_TTL_SEC = 3600`).
- **Instant Revocation:** Every authenticated request joins `sessions` live against `users.active = 1` so deactivating a user revokes access immediately.
- **CSRF Protection:** All state-changing cookie requests require matching same-origin `Origin`/`Referer` plus `X-Requested-With: 3doctor-spa`.

| Role | UI Badge | Audience | Dashboard (`/`) Visibility | PDPA Name Masking | ทะเบียนประชากร (`/personal`) | Admin (`/admin`) & Sync (`/sync`) |
| --- | --- | --- | --- | --- | --- | --- |
| `SUPER_ADMIN` | `Super Admin` | ผู้ดูแลระบบ สสอ.สอง | All subdistricts (`ตำบล`) district-wide | **Unmasked** | **Allowed** (read-only) | **Allowed** (`/admin`, `/sync`) |
| `ADMIN` | `Admin` | เจ้าหน้าที่ สสอ.สอง | All subdistricts (`ตำบล`) district-wide | **Unmasked** | **Allowed** (read-only) | Denied (redirected to `/`, API `403`) |
| `UNIT_ADMIN` | `หัวหน้า` | หัวหน้า รพ.สต. | Assigned service unit(s) only (`users.unit_code` → `villages`) | **Masked server-side** + `PDPA` header badge | Denied (redirected to `/`, API `403`) | Denied (redirected to `/`, API `403`) |
| `STAFF` | `เจ้าหน้าที่` | เจ้าหน้าที่ รพ.สต. / อสม. | Assigned service unit(s) only (`users.unit_code` → `villages`) | **Masked server-side** + `PDPA` header badge | Denied (redirected to `/`, API `403`) | Denied (redirected to `/`, API `403`) |

---

## 3. Core Product Modules

All dashboard tabs share a **Global Filter Bar (`GlobalFilterBar`)** combining:
- **Fiscal Year Selector (`เลือกปีงบประมาณ`):** Backed by `GET /api/budget-years`, displaying all fiscal years with data (`availableYears`) plus `currentBudgetYear`, defaulting to `defaultBudgetYear` (`currentBudgetYear` once synced; otherwise newest synced year), and driving all module queries.
- **Cascading Tambon & Service-Unit Multi-Selects (`TambonMultiSelect` + `UnitMultiSelect`):** Backed by `GET /api/dashboard/units?budgetYear=...` ([ADR-0010](docs/adr/0010-dashboard-unit-analytics-and-executive-overview.md)), allowing district officers and multi-unit users to filter across subdistricts and/or service units (`17` รพ.สต./รพ./สสช., without สสอ.สอง) simultaneously across all tabs. Single-unit `UNIT_ADMIN`/`STAFF` display a compact scoped-unit badge instead.

All client-side Excel exports include the active fiscal year in the filename (`<module>_<budgetYear>_YYYY-MM-DD.xlsx`).

### 3.0 `ภาพรวมหน่วยบริการ` (`GET /api/dashboard/overview`, `GET /api/dashboard/unit-detail`, `GET /api/dashboard/trends`, District & Multi-Unit Default Tab — [ADR-0010](docs/adr/0010-dashboard-unit-analytics-and-executive-overview.md), [ADR-0012](docs/adr/0012-yoy-comparison-and-unit-progress-snapshots.md))
- **Pace Header ([ADR-0016](docs/adr/0016-pace-concept-and-visual-language.md)):** Pure-SQL aggregation across all four active datasets. One computed Thai sentence says which jobs are ahead of or behind the elapsed share of the fiscal year, above a chart of the three jobs on a month axis with a "today" line; it expands to the six NCDs items and the two CARB items. A past year shows results without a verdict.
- **Service-Unit Roster:** One row per unit (`17` units, สสอ.สอง excluded) with three meters that carry the same "today" tick and the count of people left, question-style filter chips with counts, and a sort select. People without a unit are stated in a footnote, so the totals still add up.
- **Last-Year Marker (Opt-In Lazy):** Optional `เทียบกับปีงบประมาณ` selector (default off = zero extra queries) marks the result at the end of an earlier synced year on every bar and meter, and adds those results to the aggregate Excel export (`overview_<budgetYear>_vs_<compareYear>_YYYY-MM-DD.xlsx`).
- **Daily Progress Trends (Lazy Collapsible):** Collapsed by default `แนวโน้มความก้าวหน้าตามเวลา` card backed by `unit_progress_snapshots` (auto-captured idempotently per `Asia/Bangkok` day on sync commit/touch; since `0009` it also keeps volunteers done per item, volunteers not started and citizens reached, which no page shows yet) and `GET /api/dashboard/trends` (`30 วัน` / `90 วัน` / `ทั้งปี` 3-line chart across NCDs, CARB, and Elderly coverage).
- **Drill-Down & Export:** A row opens in place with talking points computed from its figures, the elderly backlog per village and volunteers done per item (counts only, loaded when opened). Its buttons open the unit's elderly waiting list, or `NCDs` or `นับคาร์บ` filtered to that unit, plus aggregate-only `.xlsx` export (`overview_<budgetYear>_YYYY-MM-DD.xlsx`, zero PII).

### 3.1 `5 บทบาท NCDs` (`GET /api/ncds`, `ncds_records`)
- **Header (#87):** The day of the fiscal year, a computed headline and one bar per stage (`ขั้นของงาน` in `GLOSSARY.md`). A note says how many completed all six items last fiscal year, how many of them are still listed and how many have not started. These counts come from `GET /api/ncds/last-year`, which compares names inside the Worker and returns none.
- **Pace section (#87):** One bar per item with the share of volunteers done, a "today" line and a marker for the end of last fiscal year. Beside it, four comparisons with the people in the volunteers' care (#90): citizens screened, advice for people with chronic disease, home visits to homebound or bedridden elderly, and อสค. members.
- **Who starts late (#90):** Share of อสม. who have started, by number of people aged 35 and over in their care, and the stages of female and male อสม. (read from the name prefix). The sentences state shares and claim no cause.
- **Service units (#88):** Two views of the same units: stacked bars of the stages, by percent or head count, and a heatmap table of the share done per item. Selecting a unit fills a card with four facts and talking points computed from this report only. With one unit in scope the two views are left out and the card shows alone. Volunteers without a known unit are counted in a note. Below the card, the unit's อสม. by village and stage, and the four comparisons for that unit (#90); with one unit in scope those comparisons are already beside the pace chart and are not repeated.
- **Citizens per volunteer (#89):** A histogram of อสม. by citizens screened (1 to 25, then 26 or more), with last fiscal year as a stepped line on the same axis. A computed sentence states last year's typical range (the narrowest one that holds more than half of the อสม.), how many screened nobody and how many screened one. A done status without a head count is stated apart, never as zero. Beside it, อสม. by the share of the people in their care that they have screened (#90).
- **No list of volunteers:** The status of each อสม. is kept and shown by the 3-doctor system. This tab shows charts and totals only: no names, no advice on what one อสม. should do next, and no export of rows.
- **Volunteer-care counts ([ADR-0017](docs/adr/0017-volunteer-care-counts-on-the-ncds-tab.md)):** `GET /api/ncds?care=1` adds, for each อสม., the main village and how many people they look after (35–59, 60+, chronic disease, homebound or bedridden, อสค. members), with sums per unit and for the district. Counts only, inside the user's Service-Unit scope. The browser adds them up for the area on view. When the registry is empty, cannot be read or matches nobody, each panel says so instead of showing zeros. A footnote says what the registry is, its date and how many อสม. were matched.

### 3.2 `นับคาร์บ` (`GET /api/carb/summary`, `carb_records`)
- **Header (#94):** The day of the fiscal year, a computed headline with the อสม. who have not started and the citizens counted this year and last year, and one bar per stage (`ขั้นของงานนับคาร์บ` in `GLOSSARY.md`). Those who have not started are split into names listed last year and new names. A note says what became of those who did both items last year. For a year that has ended, the headline gives those who did both items instead of those who have not started.
- **Pace section (#94):** One bar per item with a "today" line and a marker for the end of last fiscal year; citizens counted against the population of the area, as a base and not a target; and the rate so far beside the rate that would equal last year, per day or, when both are below one a day, per week. A year without a year before shows no comparison, and a past year shows no rate.
- **Bottleneck section (#95):** Three bars, each split in two on a 0–100% scale: อสม. who count for citizens and those who do not, the people in care of each, and the people with those who have started who are counted. A sentence says from the figures whether most uncounted people are with อสม. who have not started or with those who counted for few. Beside it, อสม. who counted in both years against their own last year. Without a year before that part is left out, and the figures on people in care are left out when the registry knows none of the อสม. on one side.
- **Follow-up section (#95):** The size of each group that does not count for citizens yet (`กลุ่มที่ควรติดตาม` in `GLOSSARY.md`) and what the group counted last year, how many more citizens would be counted if every อสม. matched their own last year, and where the people with diabetes are by stage beside all people in care. Counts only: no names, no list and no buttons.
- **Distribution section (#96):** How many citizens each อสม. counted for: one histogram per fiscal year on the same horizontal axis, each with its own vertical scale, and a sentence with the middle half of each year. อสม. who counted for nobody are left out and stated. Beside it, อสม. by the share of the people in their care that they counted.
- **Service-unit section (#97):** A computed sentence with the share of the people counted that the five highest units hold, and how many units and villages have nobody counted. Two views of the units: อสม. by stage (percent or head count), or people counted against the population of the area with a "today" line and last year's result. A picked unit opens its card: four facts, talking points computed from its figures, and its อสม. by village. A single unit shows the card and the villages only.
- **No list and no export:** The tab shows charts and totals only. The 3-doctor system has the list of อสม. No page uses `GET /api/carb` any more.
- **Summary figures ([ADR-0018](docs/adr/0018-carb-tab-figures.md)):** `GET /api/carb/summary` returns counts for the area on view, each service unit and each village: stages, citizens counted, comparison with the fiscal year before, people in care and population. No names and no entry per อสม. The whole tab uses it.

### 3.3 `คัดกรองผู้สูงอายุ` (`GET /api/elderly`, `/api/elderly/action-plan`, `/api/elderly/wait`, `/api/elderly/screened`)
- **ภาพรวม (Overview):** Pure SQL aggregation (`elderly_ok_records` normalized columns + `elderly_wait_records` grouped counts, zero eager wait-row JSON transfer — [ADR-0011](docs/adr/0011-lazy-elderly-wait-action-plan-and-paid-read-indexes.md)) driving 4 KPI cards (`คัดกรองแล้ว`, `รอคัดกรอง`, `ผลปกติ`, `ผลเสี่ยง`), result distribution donut chart (`ElderlyResultChart`), toggleable per-tambon / per-unit stacked bar chart (`ElderlyTambonChart`), per-unit coverage & risk summary heatmap (`ElderlyUnitPerformanceChart` with aggregate-only `.xlsx` export `elderly_units_<budgetYear>_YYYY-MM-DD.xlsx` and trailing `ยังไม่ระบุหน่วยบริการ` row when applicable), and 9-dimension risk bar chart (`ElderlyDimChart`, sorted highest risk first with `%` / `จำนวน` toggle).
- **ใบงานรายหมู่บ้าน / อสม. (Action Plan — Lazy):** Pure-SQL village backlog and responsible-volunteer (`อสม.รับผิดชอบ`) coverage breakdown with one-click drill-down into filtered `รอคัดกรอง` and PDPA-safe filtered worksheet `.xlsx` export (using opaque `screenerHash` tokens for non-district roles).
- **รอคัดกรอง (Waiting List — Lazy Server-Paginated):** Server-paginated `GET /api/elderly/wait` (50/page) with debounced PDPA-safe search, SQL village dropdown filter (`หมู่ที่ / หมู่บ้าน` resolved from `villages`), sort, sticky name-column (`ชื่อ-นามสกุล`) horizontal-scroll table showing `หน่วยบริการ` and `หมู่บ้าน`, and multi-page `.xlsx` export (`elderly_wait_<budgetYear>_YYYY-MM-DD.xlsx`).
- **คัดกรองแล้ว (Screened List — Lazy Server-Paginated):** Server-paginated SQL table (50/page, year-, multi-tambon-, and multi-unit-aware) with sticky `ชื่อ-นามสกุล` column, `หน่วยบริการ` column, server-side `ปกติ`/`เสี่ยง` filter, Buddhist Era (`พ.ศ.`) birth year display (`formatBirthYear`), in-page search, and multi-page `.xlsx` export (`elderly_screened_<budgetYear>_YYYY-MM-DD.xlsx`).

### 3.4 Sync Console (`/sync`, `SUPER_ADMIN` only) & Thailand Auto-Sync Runner
- **Hybrid `colo: "BKK"` Pipeline (ADR-0007):**
  - **Manual Sync (`src/client/lib/sync-client.ts`):** `SUPER_ADMIN` browser in Thailand calls `POST /api/sync/fetch-raw` (Worker Proxy-Fetch executes CI4 login + CSRF refresh + Excel export using Worker Secrets and streams raw `.xlsx` + `X-CF-Colo` back in `< 2ms` CPU). The browser lazy-loads `@shared/excel-parser` (SheetJS), strips `เลขบัตรประชาชน`, computes deterministic SHA-256 `contentHash`, calls `POST /api/sync/touch` (1-row D1 skip if unchanged), or runs `stage` → chunked `chunk` (250 rows) → atomic `commit` (`sync_meta.active_run_id` swap + automatic `abort` on failure).
  - **Automated Daily Sync (`scripts/th-sync-runner.mjs`):** Runs daily on a Thailand host via a systemd user timer (`08:00 ICT`, after `00:00 UTC` D1 quota reset) authenticating with `Authorization: Bearer <SYNC_RUNNER_TOKEN>` (timing-safe SHA-256 comparison), targeting `getCurrentBudgetYear()` automatically (Oct-1 rollover in `Asia/Bangkok`).
- **Observability:** Year-specific 4-module `sync_meta` status cards (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`), live elapsed timer, chunk progress + `X-CF-Colo` banner, Sonner toasts, and color-coded `Terminal` log output.

### 3.5 `ทะเบียนประชากร 3หมอ` (`/personal`, `SUPER_ADMIN` & `ADMIN` only, Read-Only — [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md), [ADR-0013](docs/adr/0013-personal-analytics-and-elderly-unit-resolution.md))
- **Excluded from `/` Dashboard:** Never appears in the general Dashboard tabs and inaccessible to `UNIT_ADMIN` / `STAFF` (`403`).
- **2-Stage Incremental Resumable Sync:** `SUPER_ADMIN` (via `/sync` or `scripts/th-sync-runner.mjs --module PERSONAL`) runs Stage 1 (`POST /api/sync/personal/sync-list-batch` scanning `fetch_personal`) and Stage 2 (`POST /api/sync/personal/sync-detail-batch` enriching up to 20 `modalPersonal` records per call: people without details first, then the oldest details, with optional `--refresh-older-than-days`).
- **Encrypted National IDs:** Citizen and อสม. national IDs are encrypted inside the Worker using AES-256-GCM (`PERSONAL_PII_KEY` Worker Secret) with `cid_hmac` blind indexing for exact 13-digit lookup; table lists display `cid_masked` only, while the read-only Detail Modal (`GET /api/personal/:personalId`) decrypts full national IDs and records `VIEW_PERSONAL_DETAIL` (`personal_id` only) in `audit_log`.
- **2-Tab Workspace (Read-Only):**
  1. **`ทะเบียนรายชื่อ` (Default, 50/page):** Primary filter by `สังกัดหน่วยบริการ` (`hospcode` 9-digit + `units.hospcode9` Thai unit name + `ยังไม่ดึงรายละเอียด / ไม่ระบุสังกัด`), `ตำบล`, status, elderly group, อสค. status, 7 chronic disease groups, **`ช่องว่าง 3 หมอ` (`doctorGap`)**, detail sync state, active/inactive state, and search (including exact 13-digit CID via `cid_hmac`). No edit, delete, or individual Excel export actions.
  2. **`วิเคราะห์กลุ่มเปราะบาง & 3 หมอ` (Lazy, `GET /api/personal/analytics`):** Loaded only on tab open; aggregates strictly over detail-synced active records (`is_active = 1 AND detail_synced_at IS NOT NULL`) with a live coverage banner, clickable vulnerable-group & 3-doctor gap KPI cards, 7-chronic-disease bar chart, toggleable **รายหน่วยบริการ / รายตำบล** summary table with one-click drill-down into Tab 1, and **Zero-PII aggregate-only Excel export** (`personal_analytics_<unit|tambon>_YYYY-MM-DD.xlsx`).
- **Elderly Screening Unit-Resolution Boost:** `buildUnitResolverForChunk('ELDERLY_OK')` uses detail-synced `personal_records` (`doctor1_name` + `hospcode` → active `units.hospcode9`) as a fail-closed fallback tier before sole-unit tambon fallback to reduce unmapped `elderly_ok_records` (`unit_code = ''`).

### 3.6 Admin Portal (`/admin`, `SUPER_ADMIN` only — [ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md))
- **4-Tab Management Workspace (Light Clinical Theme):**
  1. **ผู้ใช้งาน (`users`):** Add/edit Google accounts with `normalizeEmail()`, 4-tier RBAC, multi-unit assignment (`users.unit_code` with live covered-villages preview), soft-disable with instant D1 `sessions` revocation, and fail-closed self-lockout guardrails.
  2. **หน่วยบริการ (`units`):** Manage all 18 Song District facilities (`code`, `hospcode9`, `legacy_5digit_code`, `service_type`, canonical 8 subdistricts) plus an unmapped `personal_records.hospcode` helper banner.
  3. **พื้นที่อำเภอสอง (`areas` — 8 ตำบล / 85 หมู่บ้าน):** Per-unit coverage summary cards + 85-village table (1:1 responsible unit mapping seeded from `thaiphc-portal-db-prod`), inline/modal editing, and multi-select **Bulk Assign** that immediately refreshes active `elderly_wait_records.unit_code`.
  4. **บันทึกการใช้งาน (`audit_log`):** Read-only, server-paginated (`50/page`) viewer with `action`, search (`email`/`details`), and date-range filters; records every `/admin` mutation without PII.

---

## 4. Data Scoping, Privacy & Audit Guarantees

- **Strict Fiscal Year Validation (Fail-Closed):** Every `budgetYear` parameter passes `normalizeBudgetYear()` (`2565..2650`), rejecting malformed or injection inputs fail-closed (`400`).
- **SQL Service-Unit Scoping (Fail-Closed — [ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md)):** Every dashboard query computes scope via `resolveUserAccessScope()` (`computeUserUnitScope()`) and filters rows in parameterized SQL `WHERE tambon IN (...) AND unit_code IN (...)`. Non-district users without an active `unit_code` receive fail-closed sentinels (`['__NO_UNIT__']`, `0` rows returned).
- **PDPA Data Minimization & Server-Side Masking:**
  - `เลขบัตรประชาชน` is unconditionally stripped by `@shared/excel-parser`, rejected by Zod sync schemas (`FORBIDDEN_PII_FIELD`), and blocked by a D1 SQL `CHECK` constraint on `elderly_wait_records`.
  - For non-district roles (`UNIT_ADMIN` / `STAFF`), `maskName()` masks exact whitelisted columns (`ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, `อสม.รับผิดชอบ`) before JSON serialization; `คำนำหน้า` remains unmasked for readability.
- **Log Hygiene & Audit Trail:** `maskPII()` redacts 13-digit Thai PIDs, phone numbers, and personal name fields from logs and Sync Console diagnostics. D1 `audit_log` records `LOGIN_SUCCESS`, `LOGIN_DENIED`, `VIEW_SYNC_STATUS`, `RUN_FETCH`, `VIEW_PERSONAL_DETAIL`, and `/admin` mutation events.

---

## 5. Explicit Non-Goals

- **Read-Only Presentation of 3doctor Data:** The dashboard never writes back to `3doctor.hss.moph.go.th` or edits clinical records.
- **No Unapproved UI Redesign or Feature Expansion:** Visual changes require explicit PO approval per [DESIGN.md](DESIGN.md) and [docs/agent-workflow.md](docs/agent-workflow.md).
- **No Automated Production Deployments in CI:** GitHub Actions remains strictly quality-only (`permissions: contents: read`, zero Cloudflare deploy secrets).
