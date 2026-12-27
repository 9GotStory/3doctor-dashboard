# ADR-0009: Phase 2 Admin Portal (`/admin`), Song District Area Master Data & Service-Unit Scoping

- **Status:** Accepted. Editing of service units and villages (section 3), and for `ELDERLY_OK` the tambon condition and the order of steps (section 2), superseded by [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)
- **Date:** 2026-12-23
- **Scope:** Full-Stack Architecture (`migrations/0006_admin_areas_and_unit_scoping.sql`, `src/shared/`, `src/worker/`, `src/client/`, `scripts/seed-song-areas-from-thaiphc.mjs`), RBAC, Service-Unit Scoping, Admin Portal UI (Tier 2 PO Approved)
- **Amended by:** [ADR-0030](0030-the-worker-reads-thaiphc.md) (the Worker reads thaiphc every day; the script is no longer the only way in)

---

## Context

> _Amends [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md) and [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md) (Tambon-only row-level access scoping for `UNIT_ADMIN`/`STAFF`), because Song District (`5406`) contains multiple subdistricts served by 2–3 distinct health facilities (e.g., ห้วยหม้าย, หัวเมือง, สะเอียบ, เตาปูน each have 3 units, while โรงพยาบาลสอง covers 16 villages spanning บ้านหนุน and บ้านกลาง). Scoping solely by `ตำบล` exposes data from neighboring service units' villages to staff who do not cover those villages._

Additionally, Phase 1 required Wrangler CLI commands to manage authorized `users`, map 9-digit `units.hospcode9` codes for `/personal`, and inspect `audit_log`. Meanwhile, authoritative Song District (`5406`) geographic reference data already exists in sibling Cloudflare D1 database `thaiphc-portal-db-prod` (`8 subdistricts`, `18 health services` with 9-digit `hospcode9` and `service_type`, and a clean **1:1 mapping across all 85 villages**).

---

## Decision

### 1. Decoupled Song District Area Master Data in D1 (`migrations/0006_admin_areas_and_unit_scoping.sql`)
Store non-PII geographic & service-unit master data directly in `3doctor-dashboard`'s D1 database (16 tables total), seeded on-demand via `scripts/seed-song-areas-from-thaiphc.mjs` without coupling Workers across projects or duplicating volunteer PII:

- **`subdistricts` (`8` rows):** `code` (`540601`–`540608`), `name_th`, `name_en`, `postal_code`, `updated_at`. Serves as the canonical subdistrict dropdown source in `/admin` to eliminate typos (`ห้วเมือง`, `ทุุ่งน้าว`).
- **`units` (extended `18` rows):** Preserves `code` (PK), `name`, `tambon`, `hospcode9`, `active`, `updated_at`, and adds `legacy_5digit_code`, `service_type`, `subdistrict_code`, `notes`. Enforces non-empty `hospcode9` uniqueness on active units (`9`-char `[A-Z0-9]{9}`). Populating all 18 `hospcode9` codes automatically enables Thai unit name display in `/personal`.
- **`villages` (`85` rows):** `code` (9-digit PK, e.g., `540602005`), `village_code_8digit` (`54060205`), `subdistrict_code`, `tambon`, `village_no` (`INTEGER`), `name_th`, `unit_code` (nullable FK → `units(code)` for 1:1 responsible unit mapping), `is_primary_location` (`0/1`), `households` (`INTEGER`, optional), `notes`, `active` (`0/1`), `updated_at`.

### 2. Service-Unit Scoping for `UNIT_ADMIN` & `STAFF` (Zero Extra D1 Write Amplification)
Upgrade non-district scoping from subdistrict-only (`users.tambon`) to **Service-Unit Scoping (`users.unit_code`)** while keeping `SUPER_ADMIN` / `ADMIN` unrestricted district-wide and `/personal` strictly restricted to `SUPER_ADMIN` / `ADMIN`:

- **Dataset `unit_code` Column (`0` Extra D1 Row Writes):** Add `unit_code TEXT NOT NULL DEFAULT ''` to all four `WITHOUT ROWID` dataset tables (`ncds_records`, `carb_records`, `elderly_wait_records`, `elderly_ok_records`) with **zero secondary indexes**, preserving the 1 write/row budget from `0005_cluster_dataset_tables.sql`.
- **Deterministic `unit_code` Resolution (Computed at Sync Commit, Migration Backfill, and Village Reassignment):**
  1. **`NCDS` & `CARB` (`100%`):** Match `สังกัดหน่วยบริการ` → `units.name` → `units.code`.
  2. **`ELDERLY_WAIT` (`100%`):** Normalize `หมู่ที่` (strip leading `'` and leading zeros) and match `(tambon, village_no)` → `villages.unit_code`.
  3. **`ELDERLY_OK` (`99.77%+` measured on live 2570 data):** Match `(tambon, screener)` (then district-unique `screener`) against active อสม. in `ncds_records` (`สังกัดหน่วยบริการ` → `units.code`); if still unresolved and the tambon has strictly 1 active unit serving its villages (e.g., `ทุ่งน้าว`, `แดนชุมพล`), assign that sole unit; otherwise leave `unit_code = ''` (**fail-closed**: visible to `SUPER_ADMIN`/`ADMIN`, never leaked across units to `UNIT_ADMIN`/`STAFF`).
- **Fail-Closed Read Enforcement:**
  - `UNIT_ADMIN` / `STAFF` accounts bind to one or more active service units via `users.unit_code` (comma-separated, e.g. `6414` or `6414,6426`).
  - `computeUserUnitScope(user)` returns `[]` for `SUPER_ADMIN`/`ADMIN`, parsed unit codes for `UNIT_ADMIN`/`STAFF`, or `['__NO_UNIT__']` (fail-closed) when unset.
  - Read queries narrow by both the unit's covered `tambon`s (preserving fast PK range scans on `(sync_run_id, tambon, row_index)`) **and** `unit_code IN (...)`. UI `TambonMultiSelect` may only further narrow within the unit's covered tambons.
  - Whenever `SUPER_ADMIN` reassigns villages to a different unit in `/admin`, the Worker re-resolves `unit_code` on active `elderly_wait_records` runs so scoping updates immediately without waiting for the next daily sync.

### 3. `SUPER_ADMIN`-Only `/admin` Portal (4 Tabs, Light Clinical Theme — Tier 2 PO Approved)
- **Access Control:** `/admin` and `/api/admin/*` require `ROLES.SUPER_ADMIN` via session cookie (`allowSyncRunner: false`). Non-`SUPER_ADMIN` users receive `403` from API and redirect to `/`. State-changing requests enforce existing same-origin CSRF checks (`Origin`/`Referer` + `X-Requested-With: 3doctor-spa`).
- **Soft-Disable Only & Self-Lockout Guardrails:**
  - No hard delete on `users`, `units`, or `villages` — toggle `active = 1 / 0` only. Deactivating a user (`active = 0`) immediately deletes their rows from `sessions` in D1.
  - Server-side fail-closed guards block modifying one's own `role` or `active` status, and block demoting/deactivating the last active `SUPER_ADMIN`.
- **4 Tabs in Light Clinical Theme (`DESIGN.md`):**
  1. **ผู้ใช้งาน (`users`):** Search/filter, create/edit modal with `normalizeEmail()`, role picker, multi-unit selector (`unit_code`) showing live preview of covered tambons & villages, self-lockout protection, `MobileCardList` on `<768px`.
  2. **หน่วยบริการ (`units`):** Search/filter, unmapped `personal_records.hospcode` helper banner, create/edit modal (`code`, `hospcode9`, `legacy_5digit_code`, `name`, `service_type`, `tambon`, `active`, `notes`), responsible village counts.
  3. **พื้นที่รับผิดชอบ อำเภอสอง (`areas`):** Per-unit coverage summary + 85-village table with subdistrict/unit/search filters, inline/modal edit (`unit_code`, `is_primary_location`, `households`, `notes`, `active`), and multi-select **Bulk Assign** to a service unit.
  4. **บันทึกการใช้งาน (`audit_log`):** Read-only, server-paginated (`50/page`), filterable by `action`, search (`email`/`details`), and date range. Every `/admin` mutation records an audit entry (`ADMIN_USER_CREATE`, `ADMIN_USER_UPDATE`, `ADMIN_UNIT_CREATE`, `ADMIN_UNIT_UPDATE`, `ADMIN_VILLAGE_UPDATE`, `ADMIN_VILLAGE_BULK_ASSIGN`) with zero PII.

---

## Considered Options

- **Keep Tambon-Only Scoping:** Rejected because subdistricts with 2–3 รพ.สต. expose neighboring units' volunteer and elderly records to staff who do not cover those villages.
- **Cross-Project `THAIPHC_DB` D1 Binding:** Rejected to avoid tight coupling between independent Workers, allow local `/admin` edits without upstream overwrite conflicts, and preserve 100% offline testability.
- **Runtime `json_extract` Join for `ELDERLY_OK` Scoping:** Rejected after live benchmarking showed `~30s` latency on D1; pre-computing `unit_code` at commit/backfill keeps read queries under `2ms` with zero secondary index write cost.

---

## Consequences

### Positive
- Eliminates cross-unit data exposure for `UNIT_ADMIN` / `STAFF` across all 4 Dashboard modules while staying within D1 Free Tier's `100k` row writes/day and Workers Free's `10ms` CPU limit.
- Gives `SUPER_ADMIN` complete self-service administration for users, units (`hospcode9`), Song District's 85 villages, and `audit_log` without Wrangler CLI access.
- Immediately lights up Thai service unit labels on `/personal` once the 18 `hospcode9` values are seeded.

### Trade-offs & Operational Guardrails
- After deploying `0006_admin_areas_and_unit_scoping.sql`, run `scripts/seed-song-areas-from-thaiphc.mjs` to populate the 8 subdistricts, 18 units (fixing legacy typos), 85 villages, and backfill `unit_code` on existing active dataset runs.
- Existing `UNIT_ADMIN` / `STAFF` accounts must have `users.unit_code` assigned in `/admin` (otherwise fail-closed `0` rows). On Production, only 1 `SUPER_ADMIN` currently exists so migration impact is zero.

## References

- Related ADRs: [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md), [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md), [ADR-0008](0008-personal-registry-and-four-tier-rbac.md)
- Domain & Governance Docs: [GLOSSARY.md](../../GLOSSARY.md), [AGENTS.md](../../AGENTS.md), [PRODUCT.md](../../PRODUCT.md), [DESIGN.md](../../DESIGN.md)
