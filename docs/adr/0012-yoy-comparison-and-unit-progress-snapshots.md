# ADR-0012: Multi-Year YoY Comparison & Daily Unit Progress Snapshots (Phase 4B)

- **Status:** Accepted; the trend series and its chart are superseded by [ADR-0024](0024-work-by-period-and-shrunken-source-files.md)
- **Date:** 2026-12-23
- **Related:** [ADR-0010](0010-dashboard-unit-analytics-and-executive-overview.md), [ADR-0011](0011-lazy-elderly-wait-action-plan-and-paid-read-indexes.md)

---

## 1. Context

Production D1 now permanently retains three consecutive Thai fiscal years (`2568`, `2569`, `2570`) across all four dataset modules, and the daily Thailand auto-sync runner (`scripts/th-sync-runner.mjs`) refreshes active datasets every morning. However:
1. The Executive Overview (`ภาพรวมหน่วยบริการ`) could only display a single fiscal year at a time, offering no year-over-year (YoY) delta against prior fiscal years.
2. Because `sync_meta.active_run_id` swaps atomically on each sync commit (replacing older staged/superseded runs), there was no lightweight historical time-series of per-unit progress percentages to visualize coverage momentum over time.

---

## 2. Decision

### 2.1 Daily Progress Snapshot Table (`migrations/0008_unit_progress_snapshots.sql`)

Add a single compact table `unit_progress_snapshots` (bringing total D1 tables from 16 → 17):
- `PRIMARY KEY (budget_year, snapshot_date, unit_code)` where `snapshot_date` is the `Asia/Bangkok` calendar date (`YYYY-MM-DD`).
- Stores aggregate-only metrics per unit (`ncds_total`, `ncds_avg_percent`, `carb_total`, `carb_avg_percent`, `elderly_screened`, `elderly_normal`, `elderly_risk`, `elderly_wait`, `elderly_coverage_percent`, `elderly_risk_percent`, `captured_at`) — **zero PII**.
- `idx_unit_progress_snapshots_year_unit_date` on `(budget_year, unit_code, snapshot_date)` for instant unit-scoped range scans (`STAFF`/`UNIT_ADMIN`), complementing the clustered `WITHOUT ROWID` primary key `(budget_year, snapshot_date, unit_code)` for district-wide scans.
- The percent columns are `NOT NULL`, so a percentage with no rows behind it is stored as `0` beside a zero total. Readers must check the total first: `/api/dashboard/trends` returns `null` for such a percentage (#78).
- `migrations/0009_snapshot_item_counts.sql` (#81) adds head counts: volunteers done per NCDs item and per CARB item, volunteers who have not started, and citizens screened and invited. `NULL` means not recorded: a day captured before `0009`, or a job the unit had no rows in. History before `0009` cannot be filled in later. After a Worker rollback, a commit on the same day updates the older columns only, so that day's new counts can be out of step until the new Worker captures again.

### 2.2 Automatic Idempotent Capture on `POST /api/sync/commit` & `POST /api/sync/touch`

- Whenever `POST /api/sync/commit` commits an active run for any dataset module (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`), the Worker calls `captureDailyProgressSnapshot(db, budgetYear, nowMs)`:
  - Computes current per-unit aggregates via `queryDashboardOverview(db, budgetYear, [], {})`, and citizens screened and invited from the NCDS and CARB rows in use (#81).
  - Atomically prunes vanished same-day rows (e.g., if `unit_code = ''` unmapped rows were resolved later that day) and upserts (`INSERT ... ON CONFLICT(budget_year, snapshot_date, unit_code) DO UPDATE`) ~18–19 rows for today's Bangkok date (`YYYY-MM-DD`) in a single D1 batch.
  - Multiple module commits on the same day cleanly update that day's snapshot row (idempotent, ~19 rows/day).
- Whenever `POST /api/sync/touch` short-circuits an unchanged dataset hash (`skipped: true`), it calls `captureDailyProgressSnapshot(db, budgetYear, nowMs, { skipIfExistsForDate: true })` so days with zero data changes still record one baseline snapshot point without repeating overview aggregations across subsequent unchanged modules.
- Snapshot capture errors are logged safely (without PII/secrets) and never roll back an already-committed sync run.

### 2.3 Lazy Read APIs (Fail-Closed Scoping Preserved)

1. **Year-over-Year Comparison (Zero Extra Default Queries):**
   - Reuses existing `GET /api/dashboard/overview?budgetYear=<compareYear>&tambon=...&unit=...`, invoked **only** when the user explicitly selects a comparison year in `OverviewDashboard`.
2. **Progress Trend Series (`GET /api/dashboard/trends?budgetYear=<year>&days=<30|90|365>&tambon=...&unit=`):**
   - Authenticated `STAFF+`, strictly enforcing `resolveUserAccessScope()` (`resolveEffectiveTambonFilter` + `resolveEffectiveUnitFilter`).
   - Non-district roles (`UNIT_ADMIN`/`STAFF`) strictly filter `unit_code IN (...)` (never including `unit_code = ''` unmapped rows).
   - When a `tambon` filter is applied, resolves the permitted `unit_code`s covering those tambons from `units` + `villages` so the time-series respects subdistrict selection consistently.
   - Aggregates daily points across the scoped units (weighted percentages by volunteer/elderly counts so daily series matches KPI cards 100%).
   - Loaded **lazily** on the client only when the user expands the `แนวโน้มความก้าวหน้าตามเวลา` card.

### 2.4 Frontend UX (`OverviewDashboard`, Light Clinical Theme per `DESIGN.md`)

1. **YoY Comparison Selector:**
   - `<select aria-label="เทียบกับปีงบประมาณ">` in `OverviewDashboard` header (defaults to `ไม่เปรียบเทียบ`, lists other synced years from `budgetYearsQueryOptions`).
   - Renders accessible high-contrast delta chips (`▲ +X.X%` / `▼ -X.X%` / `0%`) on KPI cards, desktop matrix cells, mobile cards, and appends YoY delta columns to the aggregate Excel export (`overview_<budgetYear>_vs_<compareYear>_YYYY-MM-DD.xlsx`).
2. **Lazy Collapsible `แนวโน้มความก้าวหน้าตามเวลา` Card:**
   - Collapsed by default to keep initial Overview load minimal; expanding fetches `/api/dashboard/trends` and renders a responsive 3-line Recharts `LineChart` (NCDs Teal `#0d9488`, CARB Orange `#ea580c`, Elderly Violet `#7c3aed`) with `30 วัน` / `90 วัน` / `ทั้งปี` range selector and clear empty/single-point guidance.

---

## 3. Consequences

- **Zero Default Overhead:** Neither YoY nor Trends fires any request until the user opts in.
- **Immediate Multi-Year Utility:** Works immediately across Production's existing `2568`, `2569`, and `2570` datasets while building daily historical trend lines automatically after every sync.
- **Zero PII Stored:** `unit_progress_snapshots` stores strictly aggregate counts and percentages.
