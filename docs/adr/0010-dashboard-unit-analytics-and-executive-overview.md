# ADR-0010: Dashboard Service-Unit Analytics, Cascading Unit Filter & Executive Overview Tab (Phase 3)

- **Status:** Accepted. Name masking for unit roles superseded by [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md). `GET /api/carb` removed on 2026-12-25: no page used it, and it listed every อสม. by name.
- **Date:** 2026-12-23
- **Parent / Related:** [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), Issue `#28` (Phase 2)

---

## 1. Context

Phase 2 ([ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), PR `#29`) established Song District (`5406`) Area Master Data in D1 (`8` subdistricts, `18` active service units with `hospcode9`, `85` villages mapped 1:1 to responsible service units) and populated zero-index `unit_code` across all four active datasets (`ncds_records`, `carb_records`, `elderly_wait_records`, `elderly_ok_records`).

However, the `/` Dashboard UI and dashboard query endpoints still reflected the pre-Phase 2 tambon-only model:
1. `GlobalFilterBar` exposed only `ปีงบประมาณ` and `ตำบล` multi-select — district officers (`SUPER_ADMIN`/`ADMIN`) and multi-unit users could not filter across all dashboard tabs by `หน่วยบริการ` (รพ.สต./รพ.).
2. `คัดกรองผู้สูงอายุ` (`ElderlyDashboard`) had only a per-tambon chart (`ElderlyTambonChart`) and lacked a per-unit progress/coverage breakdown (`คัดกรองแล้ว`, `ปกติ`, `เสี่ยง`, `รอคัดกรอง`, `% ความก้าวหน้า`, `% เสี่ยง`) plus village-level filtering on the waiting list. `ElderlyScreenedTable` only forwarded single-tambon filtering (`tambons.length === 1`).
3. `NCDs` and `CARB` dashboards filtered client-side by `tambon` only, compared only `>= 2 tambons`, and displayed a single-row unit heatmap for single-unit `UNIT_ADMIN`/`STAFF` users.
4. District leadership lacked a single-screen Executive Overview Matrix summarizing all 18 service units across all 3 health programs (`NCDs`, `CARB`, `Elderly`) for monthly Song District follow-up meetings.

---

## 2. Decision

### 2.1 Backend API Enhancements (Zero Extra D1 Row Writes)

1. **`GET /api/dashboard/units?budgetYear=<year>` (Authenticated `STAFF+`):**
   - Returns canonical Song District subdistricts (`tambons`) and active `units` permitted within the caller's `resolveUserAccessScope()` (`code`, `name`, `tambon`, `coveredTambons`, `villageCount`).
   - Powers the cascading `ตำบล ↔ หน่วยบริการ` multi-select in `GlobalFilterBar`.
2. **`GET /api/dashboard/overview?budgetYear=<year>&tambon=...&unit=...` (Authenticated `STAFF+`):**
   - Computes per-unit metrics across all four active dataset runs (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`) in a single batched pure-SQL aggregation (no raw record transfer to browser, zero D1 writes).
   - Joins against active `units` and `villages` counts.
   - Emits per-unit rows: `unitCode`, `unitName`, `tambon`, `coveredTambons`, `villageCount`, `ncdsTotal`, `ncdsAvgPercent`, `carbTotal`, `carbAvgPercent`, `elderlyScreened`, `elderlyNormal`, `elderlyRisk`, `elderlyWait`, `elderlyCoveragePercent`, `elderlyRiskPercent`.
   - A percentage with no rows behind it is `null`, never `0`, in both `/overview` and `/trends`; the client shows "ไม่มีข้อมูล" and sorts such units last. `moduleUpdatedAt` carries the data date of each module, and `updatedAt` is the latest of them in calendar order (#78).
   - Includes a dedicated trailing synthetic row (`unitCode: ''`, `unitName: 'ยังไม่ระบุหน่วยบริการ'`, `isUnmapped: true`) whenever unmapped records exist within the effective filter (district roles only, since non-district roles fail-closed to active assigned `unit_code`s), ensuring table sums match top-level KPIs 100%.
3. **Multi-Unit & Multi-Tambon Support on Existing Dashboard Endpoints:**
   - `GET /api/ncds`, `GET /api/carb`, `GET /api/elderly`, `GET /api/elderly/screened` accept optional repeated/comma-separated `unit=` query params (bounded by `MAX_UNIT_FILTER_COUNT = 25`).
   - **Fail-Closed Narrowing Invariant:** Requested `unit=` and `tambon=` UI filters may **only narrow** the user's `resolveUserAccessScope()` (`computeUserUnitScope` / `computeUserScope`), never widen it. Any out-of-scope unit or tambon intersects to fail-closed sentinels (`['__NO_UNIT__']` / `['__NO_TAMBON__']` → 0 rows).
   - `GET /api/ncds`, `GET /api/carb`, and `GET /api/elderly` enrich records with canonical `unit_code` / unit name (and village name `ชื่อหมู่บ้าน` from `villages` on `elderly_wait_records`).
   - `GET /api/elderly` summary includes `units: ElderlyUnitStat[]` (combining `screened`, `normal`, `risk`, `wait`, `coveragePercent`, `riskPercent`, plus `ยังไม่ระบุหน่วยบริการ` row if applicable).
   - `GET /api/elderly/screened` accepts multi-`tambon=` and multi-`unit=`, returns `unitCode` and `unitName` on every record, and enforces server-side `maskName()` for non-district roles.

### 2.2 Frontend UX & Light Clinical Theme Preservation (PO Approved — UI Tier 2)

1. **`GlobalFilterBar` (`DashboardPage`):**
   - Adds a cascading `UnitMultiSelect` beside `TambonMultiSelect` whenever the user has `>= 2` accessible units (or is a district role). Single-unit `UNIT_ADMIN`/`STAFF` keep the compact scoped-unit `Badge`.
   - Selecting tambons filters unit dropdown options to units covering those tambons while still allowing cross-tambon selection; clearing filters resets both tambons and units.
2. **Executive Overview Tab (`ภาพรวมหน่วยบริการ` — 4th Tab):**
   - Shown as the **default first tab** for district roles (`SUPER_ADMIN`, `ADMIN`) and multi-unit users (`>= 2` accessible units).
   - Hidden for single-unit `UNIT_ADMIN`/`STAFF`, who land directly on `5 บทบาท NCDs`.
     _Amended by [ADR-0026](0026-overview-of-one-service-unit.md):_ the tab is called `ภาพรวม` and is the first page for everyone.
   - Displays 4 KPI summary cards, a sortable/searchable sticky-column Executive Summary Matrix with clinical intensity heatmap cells (no pass/fail grades, consistent with `DESIGN.md`), mobile-responsive `MobileCardList` (`<768px`), click-to-drill-down from any unit row directly into `NCDs` / `CARB` / `Elderly` pre-filtered to that unit, and aggregate-only `.xlsx` export (`overview_<budgetYear>_YYYY-MM-DD.xlsx`, zero PII).
3. **`คัดกรองผู้สูงอายุ` (`ElderlyDashboard`) Upgrades:**
   - Adds `ElderlyUnitPerformanceChart` (sorted low-to-high coverage %, includes `คัดกรองแล้ว`, `ปกติ`, `เสี่ยง (% เสี่ยง)`, `รอคัดกรอง`, `% ความก้าวหน้า`, trailing `ยังไม่ระบุหน่วยบริการ` row if non-zero, and aggregate-only `.xlsx` export `elderly_units_<budgetYear>_YYYY-MM-DD.xlsx`).
     _Amended 2026-12-26 ([Issue #106](https://github.com/9GotStory/3doctor-dashboard/issues/106)):_ removed with its `.xlsx` export. The unit section of ความคืบหน้า and the dimensions per unit of ผลการคัดกรอง take its place.
   - Adds view toggle on the Overview bar chart (`ตามตำบล` / `ตามหน่วยบริการ`).
   - Upgrades `ElderlyWaitTable` with `หน่วยบริการ`, `หมู่บ้าน` (resolved from `villages`), and a `หมู่ที่/หมู่บ้าน` dropdown filter for unit-level follow-up.
   - Upgrades `ElderlyScreenedTable` with `หน่วยบริการ` column and full multi-tambon + multi-unit server-paginated filtering & Excel export.
4. **`5 บทบาท NCDs` & `นับคาร์บ` Upgrades:**
   - Wire global `selectedUnits` filter into KPIs, charts, tables, and Excel export.
   - Upgrade `NcdsComparisonChart` and `CarbComparisonChart` to compare either `>= 2` selected units or `>= 2` selected tambons.
   - Hide single-row `UnitPerformanceChart` automatically when the scoped view has `<= 1` unit to avoid redundant UI noise for single-unit รพ.สต. users.

---

## 3. Consequences

- **Positive:** District officers gain a single-screen 18-unit executive dashboard and unit-level drill-down across all 3 health programs; รพ.สต. officers gain village-level waiting-list filtering without visual clutter.
- **Zero D1 Write Overhead:** All new analytics queries are strictly read-only SQL aggregations; no schema migration or extra D1 row writes are required.
- **Security Preserved:** All PDPA masking (`maskName`), fail-closed RBAC/unit scoping, and zero-PII aggregate export invariants remain enforced server-side.
