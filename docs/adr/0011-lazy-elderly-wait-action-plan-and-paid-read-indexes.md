# ADR-0011: Lazy Elderly Wait Pagination, Village/อสม. Action Plan & Paid D1 Read Indexes (Phase 4A)

- **Status:** Accepted. Name masking for unit roles superseded by [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md). The two lists and the action plan (decisions 1 and 3, sub-tabs) replaced by one list of people and two tables of work sheets ([ADR-0020](0020-elderly-tab-definitions-and-person-level-registry-use.md) decision 15, [Issue #107](https://github.com/9GotStory/3doctor-dashboard/issues/107)); the content of the work sheets is unchanged
- **Date:** 2026-12-23
- **Related:** [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), [ADR-0010](0010-dashboard-unit-analytics-and-executive-overview.md)

---

## 1. Context

With Cloudflare Workers Paid + D1 Paid active, the project is no longer constrained by the 100k rows-written/day D1 Free Tier cap. However, two practical performance and workflow bottlenecks remained on the `คัดกรองผู้สูงอายุ` (`Elderly`) dashboard:

1. **Eager Wait-List Payload Bottleneck:** `GET /api/elderly` previously fetched and serialized all active `elderly_wait_records` rows (`~7,764` rows district-wide) on every Overview render—even when the user only inspected the Overview KPIs and charts without opening the `รอคัดกรอง` tab.
2. **Missing Village & อสม. Action Plan for รพ.สต. Operations:** While district officers gained the 18-unit Executive Overview Matrix in Phase 3 (`#30`), service-unit teams (`UNIT_ADMIN`/`STAFF`) managing 4–8 villages lacked a dedicated village-by-village and volunteer-by-volunteer backlog breakdown with one-click filtered worksheet export.
3. **Zero Secondary Read Indexes on `unit_code` & `personal_records`:** Prior migrations intentionally omitted secondary indexes on `unit_code` (`0006`) and dropped 5 secondary indexes on `personal_records` (`0003`) solely to stay under the Free Tier write cap.

---

## 2. Decision

### 2.1 Paid D1 Read Indexes (`migrations/0007_paid_read_indexes.sql`)

Add targeted composite read indexes (zero schema changes to tables/columns, preserving all 16 D1 tables):
- `idx_ncds_run_unit_tambon` on `ncds_records (budget_year, sync_run_id, unit_code, tambon)`
- `idx_carb_run_unit_tambon` on `carb_records (budget_year, sync_run_id, unit_code, tambon)`
- `idx_elderly_wait_run_unit_tambon` on `elderly_wait_records (budget_year, sync_run_id, unit_code, tambon)`
- `idx_elderly_ok_run_unit_tambon` on `elderly_ok_records (budget_year, sync_run_id, unit_code, tambon)`
- `idx_personal_active_detail_pending` on `personal_records (is_active, detail_synced_at, personal_id)`
- `idx_personal_active_elderly_osk` on `personal_records (is_active, elderly_group, osk_status)`

### 2.2 Lazy On-Demand Elderly Endpoints (Preserving Fail-Closed Scoping & PDPA Masking)

1. **Lightweight `GET /api/elderly` Overview:**
   - Computes per-unit `wait` counts via pure-SQL `GROUP BY unit_code` instead of streaming all raw `elderly_wait_records` JSON rows.
   - Returns `wait: { updatedAt, lastStatus, total, records: [] }` (schema-compatible, cutting overview payload from multi-MB to a few KB).
2. **Server-Paginated `GET /api/elderly/wait` (`50` rows/page):**
   - Accepts `budgetYear`, `page`, `tambon` (multi), `unit` (multi), `village` (`tambon|villageNo` validated `1..99`), `screenerHash` (opaque 32-hex keyed HMAC-SHA-256 token), `search`, and `sort` (`name_asc` / `name_desc` / `tambon_asc` / `tambon_desc`).
   - Enriches each row with canonical `หน่วยบริการ` and `ชื่อหมู่บ้าน` from `units` / `villages`, strips `เลขบัตรประชาชน`, and enforces server-side `maskName()` for non-district roles (`UNIT_ADMIN`/`STAFF`).
   - Also returns `villages: Array<{ key, label, count }>` (scoped before the `village` filter) so the village dropdown stays populated while filtering.
3. **Pure-SQL `GET /api/elderly/action-plan` (Lazy-loaded on Sub-Tab Activation):**
   - Computes two scoped summaries in one batched D1 round-trip:
     - `villages[]`: grouped by `(tambon, normalized village_no, unit_code)` joined to `villages` + `units`, returning `villageKey`, `tambon`, `villageNo`, `villageName`, `unitCode`, `unitName`, `waitCount`, `screenerCount`, sorted by `waitCount DESC`.
     - `screeners[]`: grouped by `(unit_code, raw อสม.รับผิดชอบ)` across `elderly_wait_records`, joined with screened counts from `elderly_ok_records.screener` within the same unit/tambon scope, returning `screenerHash` (opaque 32-hex keyed HMAC-SHA-256 token for drill-down/export without exposing unmasked PII to `UNIT_ADMIN`/`STAFF`), `screenerName` (masked via `maskName()` for non-district roles), `unitCode`, `unitName`, `villages[]`, `waitCount`, `screenedCount`, `coveragePercent`, sorted by `waitCount DESC`.
   - **PDPA Invariant for Screener Worksheet Export:** Because `UNIT_ADMIN`/`STAFF` receive masked `screenerName`, `GET /api/elderly/wait` accepts `screenerHash` (32-hex keyed HMAC-SHA-256 derived from a Worker secret with domain separation `'elderly-screener-hash-v1'`, eliminating offline brute-force confirmation) so non-district users can export a single volunteer's waiting-list worksheet cleanly while **never** receiving or transmitting unmasked raw volunteer names in JSON or URLs!

### 2.3 Frontend UX (`ElderlyDashboard`, Light Clinical Theme per `DESIGN.md`)

- Sub-tab order: `ภาพรวม` · `ใบงานรายหมู่บ้าน / อสม.` · `รอคัดกรอง (N)` · `คัดกรองแล้ว (N)`.
- `ElderlyActionPlanTab` (lazy query when active):
  - Toggle between `รายหมู่บ้าน` and `ราย อสม.รับผิดชอบ` + inline search.
  - Village view: backlog count, volunteer count, one-click `ดูรายชื่อ` (switches to `รอคัดกรอง` pre-filtered to that village) and `ใบงาน Excel` (`elderly_wait_village_m<no>_<budgetYear>_YYYY-MM-DD.xlsx`).
  - Screener view: sticky left column, `รอคัดกรอง`, `คัดกรองแล้ว`, WCAG AA heatmap `% ความก้าวหน้า`, `ใบงาน Excel` (`elderly_wait_osm_<budgetYear>_YYYY-MM-DD.xlsx`), and `MobileCardList` on `<768px`.
- `ElderlyWaitTable` upgraded to server-paginated `GET /api/elderly/wait` (50/page, debounced search, village dropdown, server sort, multi-page `.xlsx` export preserving PDPA masking).

---

## 3. Consequences

- **Performance:** Opening `คัดกรองผู้สูงอายุ` Overview drops payload size by >95% (no eager 7,764-row JSON fetch); indexed `unit_code` queries accelerate all 4 dashboard tabs and `/personal`.
- **Zero PDPA Regression:** Non-district roles never receive unmasked names in `/action-plan`, `/elderly/wait`, URLs, or Excel exports (`screenerHash` opaque matching).
- **Clean Foundation:** Read indexes in `0007` directly support Phase 4B (YoY + Snapshots) and Phase 4C (`/personal` Analytics).
