# ADR-0013: Personal Registry Vulnerable-Group & 3-Doctor Analytics + Elderly OK Unit-Resolution Fallback (Phase 4C)

- **Status:** Accepted. The analytics endpoint of section 2.1 and its tab are superseded by [ADR-0021](0021-registry-analytics-definitions.md) and gone since [Issue #116](https://github.com/9GotStory/3doctor-dashboard/issues/116). Counting only people with details fetched stands. The order of steps in section 2.4 is superseded by [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)
- **Date:** 2026-12-23
- **Related:** [ADR-0008](0008-personal-registry-and-four-tier-rbac.md), [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), [ADR-0011](0011-lazy-elderly-wait-action-plan-and-paid-read-indexes.md), [Issue #36](https://github.com/9GotStory/3doctor-dashboard/issues/36)

---

## 1. Context

1. `/personal` (`ทะเบียนประชากร 3หมอ`, strictly `SUPER_ADMIN` / `ADMIN` read-only per ADR-0008 and excluded from `/` Dashboard) previously offered only a flat 50/page table and top-level sync counts. District officers could not easily analyze vulnerable population clusters (elderly groups `กลุ่มติดเตียง` / `กลุ่มติดบ้าน` / `กลุ่มติดสังคม`, 7 chronic disease groups `dise1`–`dise8`, `อสค.` membership) or 3-doctor assignment gaps (`หมอคนที่ 1 อสม.`, `หมอคนที่ 2 รพ.สต.`, `หมอคนที่ 3 รพ.`) per service unit or subdistrict, nor drill down into residents missing a doctor.
2. In `src/worker/services/unit-resolution.ts`, `buildUnitResolverForChunk('ELDERLY_OK')` resolved `elderly_ok_records.unit_code` only from `ncds_records` (`(tambon, screener)` → district-unique `screener`) and sole-unit tambons, leaving ~4.65% of screened rows unmapped (`unit_code = ''`) when volunteer names did not match active `ncds_records` rosters. Once `personal_records` Stage 2 details are enriched, `doctor1_name` + `hospcode` (`units.hospcode9`) provides an authoritative secondary roster for matching volunteers to active Song District service units.

---

## 2. Decision

### 2.1 Pure-SQL Personal Analytics API (`GET /api/personal/analytics`, `SUPER_ADMIN` / `ADMIN` Only)

- Guarded by `requireAuth(ROLES.ADMIN)` (strictly `403` for `UNIT_ADMIN` / `STAFF`; zero mutation endpoints).
- **Detail-Synced Denominator Invariant:** All vulnerable-group, 7-chronic-disease, `อสค.`, and 3-doctor gap metrics are aggregated strictly over **detail-synced active records** (`is_active = 1 AND detail_synced_at IS NOT NULL`). Active records still pending Stage 2 detail sync (`detail_synced_at IS NULL`) are reported separately (`activeTotal`, `detailSyncedTotal`, `detailPendingTotal`, `detailCoveragePercent`) so unsynced records are never miscounted as missing doctors or unknown risk groups — allowing safe real-time use even while Stage 2 backfill is still running.
- Returns **zero PII** (aggregate counts & percentages only):
  - `totals`: `activeTotal`, `detailSyncedTotal`, `detailPendingTotal`, `detailCoveragePercent`, `elderlySocial`, `elderlyHome`, `elderlyBedridden`, `elderlyUnspecified`, `oskMember`, `oskNonMember`, `withChronicDisease`, `missingDoctor1`, `missingDoctor2`, `missingDoctor3`, `missingAnyDoctor`.
  - `diseases`: counts for each of the 8 clinical disease checkboxes (`dise1`..`dise8`) plus `dise_no` (`ไม่ทราบ / ไม่ระบุ`), computed cleanly in SQL via exact JSON token matching against `diseases_json`.
  - `byUnit`: per-`hospcode` (LEFT JOIN `units.hospcode9`, plus trailing `UNASSIGNED_HOSPCODE_FILTER` row when `hospcode = ''` rows exist among detail-synced records) breakdown of `total`, elderly groups, `oskMember`, `withChronicDisease`, `missingDoctor1`, `missingDoctor2`, `missingDoctor3`, `missingAnyDoctor`.
  - `byTambon`: per-`tambon` breakdown with the same aggregate columns.

### 2.2 `doctorGap` Filter on `GET /api/personal` (Drill-Down Contract)

- Add optional fail-closed query parameter `doctorGap` on `GET /api/personal`:
  - Allowed values: `missing_doctor1` | `missing_doctor2` | `missing_doctor3` | `missing_any` (any other non-empty value returns `400 BAD_REQUEST`).
  - Automatically implies `pr.detail_synced_at IS NOT NULL` when filtering doctor gaps so pending Stage 1 rows are never returned as missing doctors.
  - Preserves `cidMasked`-only projection in list responses (never decrypted CIDs).

### 2.3 `/personal` 2-Tab UI Upgrade (UI Tier 2, Light Clinical Theme per `DESIGN.md`)

- **Tab 1 (`ทะเบียนรายชื่อ`, default):** Existing 50/page table + detail modal + new `ช่องว่าง 3 หมอ` (`doctorGap`) filter dropdown synced to URL query params (`?doctorGap=...`). Zero extra requests on default page load!
- **Tab 2 (`วิเคราะห์กลุ่มเปราะบาง & 3 หมอ`, Lazy):** Fetches `GET /api/personal/analytics` **only when Tab 2 is activated** (`enabled: activeTab === 'analytics'`).
  - Coverage banner showing `detailSyncedTotal / activeTotal (detailCoveragePercent%)` whenever `detailPendingTotal > 0`.
  - Vulnerable-group & 3-doctor gap KPI cards (clickable to drill down into Tab 1 pre-filtered to `elderlyGroup`, `oskStatus`, or `doctorGap`).
  - Horizontal Recharts `BarChart` for the 7 chronic disease groups (`dise1`–`dise8`) with click-to-drill-down (`disease`) and high-contrast Light Clinical palette.
  - Toggleable `รายหน่วยบริการ` / `รายตำบล` comparison table (with desktop sticky first column, `MobileCardList` on `<768px`, one-click drill-down into Tab 1, and **Zero-PII aggregate-only `.xlsx` export** `personal_analytics_<unit|tambon>_YYYY-MM-DD.xlsx`).

### 2.4 `elderly_ok_records` Fallback Unit-Resolution Tier (`src/worker/services/unit-resolution.ts`)

- Extend `buildUnitResolverForChunk(db, budgetYear, 'ELDERLY_OK')` with an inline, fail-closed **Tier 2.5 fallback** (evaluated after `ncds_records` matches and before `soleUnitByTambon`):
  1. `(tambon, screener)` from active `ncds_records` (highest priority — existing Tier 1).
  2. District-unique `screener` from active `ncds_records` (existing Tier 2).
  3. **NEW Tier 2.5 — `personal_records` (`doctor1_name` + `hospcode` → `units.hospcode9` → active `units.code`):**
     - Queries `SELECT DISTINCT pr.tambon, pr.doctor1_name, u.code AS unit_code FROM personal_records pr INNER JOIN units u ON u.hospcode9 != '' AND u.hospcode9 = pr.hospcode AND u.active = 1 WHERE pr.is_active = 1 AND pr.detail_synced_at IS NOT NULL AND pr.doctor1_name != ''`.
     - Indexes both full `doctor1_name` and Thai prefix-stripped form (`นาย` / `นาง` / `นางสาว` / `น.ส.` / `ด.ช.` / `ด.ญ.`) into separate fail-closed personal maps (`(tambon, name)` and district-unique `name`): any name mapping to `>= 2` distinct active units is marked ambiguous and skipped (never guesses!).
  4. Sole-unit tambon (`soleUnitByTambon`, existing Tier 3).
  5. Otherwise `''` (fail-closed unmapped).
- Strictly inline during `ELDERLY_OK` sync chunks (1 D1 write per row, zero write contention with Stage 2 `personal_records` detail backfill, zero plaintext CID access).

---

## 3. Consequences

- **Zero Default Overhead:** Opening `/personal` still makes the exact same 2 queries (`/summary` + `/personal?page=1`); `/api/personal/analytics` loads strictly on demand when switching to Tab 2.
- **Zero Extra D1 Migration Needed:** Existing indexes (`idx_personal_active_hospcode`, `idx_personal_active_detail_pending`, `idx_personal_active_elderly_osk`, `idx_units_hospcode9`) already support all Phase 4C SQL queries cleanly.
- **Strict PDPA & RBAC Preserved:** `/personal` and `/api/personal/analytics` remain district-only (`SUPER_ADMIN` / `ADMIN`), excluded from `/` Dashboard, and zero-PII in analytics JSON & aggregate Excel exports.
