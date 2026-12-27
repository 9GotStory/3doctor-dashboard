# ADR-0008: Personal Registry (`ทะเบียนประชากร`), Encrypted National ID Storage & Four-Tier RBAC

- **Status:** Accepted. The "PDPA masked" Dashboard entries for `UNIT_ADMIN` and `STAFF` in section 1 superseded by [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md). The service unit of a person in section 2 superseded by [ADR-0021](0021-registry-analytics-definitions.md) decision 2
- **Date:** 2026-12-21
- **Scope:** Full-Stack Architecture (`migrations/0002_personal_registry_and_four_tier_rbac.sql`, `src/shared/`, `src/worker/`, `src/client/`, `scripts/th-sync-runner.mjs`), RBAC, PDPA Encryption, Sync Pipeline

---

## Context

> _Contradicts [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md) (Three-Tier RBAC: `SUPER_ADMIN` / `UNIT_ADMIN` / `STAFF` only) and [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md) (PDPA Data Minimization: zero storage of Thai national IDs across all D1 tables), but worth reopening because สสอ.สอง operates with two distinct district-level roles (`SUPER_ADMIN` as system administrator + operator, `ADMIN` as district staff user without Sync Console access) and requires an isolated, read-only Personal Registry (`ทะเบียนประชากร`) storing complete citizen records from `3doctor.hss.moph.go.th` (`PersonalController/fetch_personal` + `PersonalController/modalPersonal`), including national IDs and 9-digit service unit codes (`hospcode`), strictly restricted to district-level staff._

Unlike the four fiscal-year Excel export modules (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`), the upstream citizen registry on `3doctor.hss.moph.go.th` has three distinct characteristics:

1. **Paginated DataTables + Per-Person HTML Modal:** `GET /main/PersonalController/fetch_personal` returns paginated JSON rows (~32,669 citizens in อำเภอสอง) containing `data-id`, `data-cid`, masked names, subdistrict, and status — without `สังกัดหน่วยบริการ` (`hospcode`), full address, phone, 3-doctor assignments, elderly dependency group, อสค. status, or 7 chronic disease groups. Those fields live exclusively in `GET /main/PersonalController/modalPersonal?id=<id>&cid=<cid>` (HTML form modal).
2. **Cloudflare Free Tier Constraints:** Fetching 32,669 `modalPersonal` HTML pages cannot execute in one request on Workers Free (`10ms` CPU, `50` subrequests/invocation), and rewriting 32,669 rows every 6 hours would exhaust D1 Free's `100,000` row writes/day quota.
3. **Sensitive Data & District-Only Audience:** The Personal Registry contains full names, addresses, phone numbers, 7 chronic disease groups (PDPA Section 26 sensitive health data), and national IDs (`inputCid`, `cidDoctor1`). It must **never** appear in the general Dashboard (`/`) or be accessible to `UNIT_ADMIN` / `STAFF` accounts.
   - _Amended by [ADR-0017](0017-volunteer-care-counts-on-the-ncds-tab.md): the NCDs tab may show counts of the people in each อสม.'s care, inside the user's Service-Unit scope. Names, addresses, national IDs and registry rows still never appear there._
   - _Amended by [ADR-0020](0020-elderly-tab-definitions-and-person-level-registry-use.md): the คัดกรองผู้สูงอายุ tab may show the dependency group, sex and village of a person on its lists, and no other registry field._

---

## Decision

### 1. Expand RBAC from Three-Tier to Four-Tier Hierarchy
Upgrade `ROLES` and `ROLE_RANK` (`migrations/0002_personal_registry_and_four_tier_rbac.sql`, `src/shared/auth.ts`) while keeping fail-closed behavior and existing `UNIT_ADMIN` / `STAFF` boundaries unchanged:

| Role | Rank | UI Badge | Dashboard (`/`) | Personal Registry (`/personal`) | Sync Console (`/sync`) |
| --- | --- | --- | --- | --- | --- |
| `SUPER_ADMIN` | `4` | `Super Admin` | District-wide, unmasked | **Allowed** (read-only, full detail) | **Allowed** (`/api/sync/*`) |
| `ADMIN` | `3` | `Admin` | District-wide, unmasked | **Allowed** (read-only, full detail) | Denied (`403`) |
| `UNIT_ADMIN` | `2` | `หัวหน้า` | Tambon-scoped, PDPA masked | Denied (`403`) | Denied (`403`) |
| `STAFF` | `1` | `เจ้าหน้าที่` | Tambon-scoped, PDPA masked | Denied (`403`) | Denied (`403`) |

### 2. Single Master Personal Registry & Optional 9-Digit `units.hospcode9` Mapping
- Add `personal_records` (keyed by upstream `personal_id TEXT PRIMARY KEY`, non-fiscal-year master registry) and single-row `personal_sync_meta` (`id = 1`).
- Extend `units` with `hospcode9 TEXT NOT NULL DEFAULT ''` (+ index) to optionally resolve 3doctor's 9-digit `hospcode` (e.g., `GAxxxxxxx`) to Thai service unit names via `LEFT JOIN`, falling back gracefully to raw `hospcode` when unmapped.
- Preserve `is_active` soft-deactivation (`is_active = 0`) strictly after a 100% completed Stage 1 scan (never on partial/interrupted runs).

### 3. Application-Level AES-256-GCM Encryption + HMAC-SHA-256 Blind Index for National IDs
- **Reopen ADR-0007 ONLY for `personal_records`:** `elderly_wait_records` retains strict zero-storage of `เลขบัตรประชาชน`.
- Inside `personal_records`, never store plaintext 13-digit national IDs in D1. Instead, encrypt `citizen_cid` (`cid_encrypted`) and `doctor1_cid` (`doctor1_cid_encrypted`) using **AES-256-GCM** with Cloudflare Worker Secret `PERSONAL_PII_KEY` (256-bit key), store `cid_masked` (`X-XXXX-XXXXX-XX-X`) for safe table display, and store `cid_hmac` (HMAC-SHA-256 blind index) for exact 13-digit national ID search without exposing plaintext in D1.
- `/personal` table renders `cid_masked` only; full 13-digit national IDs are decrypted on-demand exclusively inside `GET /api/personal/:personalId` for `SUPER_ADMIN` / `ADMIN` and recorded via `VIEW_PERSONAL_DETAIL` in `audit_log` (logging `personal_id` only — never raw national IDs or names).
  - _Amended by `#64`: Stage 2 also decrypts `cid_encrypted`, in Worker RAM only, to request `modalPersonal`. No user ever receives that value._
  - _Amended by `#190`: a national ID in any other field of the registry is encrypted with the same key in `source_fields_json` ([ADR-0027](0027-keep-every-column-the-source-sends.md), decision 11). No response returns that column._
- No bulk Excel export is exposed on `/personal` in Phase 1 to limit unencrypted offline PII sprawl.

### 4. Two-Stage Incremental Resumable Sync (`fetch_personal` + `modalPersonal`)
- **Zero Raw CID Outside Worker During Sync:** Both Stage 1 (`POST /api/sync/personal/sync-list-batch`) and Stage 2 (`POST /api/sync/personal/sync-detail-batch`) execute upstream fetches inside the Worker (`colo: "BKK"`), keeping transient `data-cid` strictly in Worker RAM before encrypting into D1.
- **Stage 1 (List Sync):** Adaptively pages through `fetch_personal` (requesting `length=500..1000`, advancing by actual returned row count), skipping D1 writes when `list_hash` is unchanged (when `fullScan = false`), never clobbering unmasked names once Stage 2 has enriched a row (`detail_hash != ''`), and soft-deactivating missing rows only when a complete `fullScan = true` scan finishes from offset `0`. Supports `--list-limit` in `th-sync-runner.mjs` for quota-safe multi-day initial backfill (`migrations/0003_optimize_personal_indexes.sql` trims `personal_records` to 2 secondary indexes — `idx_personal_active_hospcode` and `idx_personal_cid_hmac` — cutting D1 index write amplification by ~3×).
- **Stage 2 (Incremental Resumable Detail Sync):** Processes up to `20` missing/stale `modalPersonal` HTML forms per Worker call (~`23` subrequests, `< 2ms` CPU, single login per batch), returning a resumable `nextStart` cursor so `scripts/th-sync-runner.mjs --module PERSONAL` (including `--refresh-older-than-days` and `--detail-limit`) and Sync Console (`/sync`) can safely backfill and incrementally refresh without hitting Cloudflare Free Tier quotas.
  - _Amended by `#64`: Stage 2 no longer pages through the upstream list, because a limited run always restarted at the top and never reached the end. It picks active people from `personal_records` (`idx_personal_active_detail_pending`): details missing or reset by a list change first, then the oldest. `nextStart` is now the number of people who failed in the current run and must be skipped. The Worker decrypts `cid_encrypted` in RAM for the `modalPersonal` request, so the national ID still never leaves the Worker except to upstream. The weekly run refreshes everyone every two weeks._

---

## Considered Options

- **Store Plaintext CID in D1:** Rejected because any SQL dump or backup would expose 32,669 raw Thai national IDs in plaintext.
- **Drop CID Entirely (Keep ADR-0007 Unchanged):** Rejected because สสอ.สอง explicitly requires complete citizen records including national ID lookup for authorized district operations.
- **Reuse `UNIT_ADMIN` or `STAFF` for สสอ.สอง Users:** Rejected because `UNIT_ADMIN`/`STAFF` are subdistrict รพ.สต. roles subject to Tambon Scoping and PDPA name masking, whereas สสอ.สอง operational users (`ADMIN`) need unmasked district-wide analytics and `/personal` access without Sync Console privileges.
- **Run Personal Sync Inside the 6-Hour `--module ALL` Cron:** Rejected because frequent full rewrites of 32,669 rows risk exhausting D1 Free's `100,000` writes/day limit; `--module PERSONAL` runs independently on a manual or daily incremental schedule.

---

## Consequences

### Positive
- Clean role separation between `SUPER_ADMIN` (system + Sync Console) and `ADMIN` (สสอ.สอง district operator) without weakening `UNIT_ADMIN`/`STAFF` isolation.
- Strong defense-in-depth for national IDs: authorized users retain full 13-digit lookup & modal inspection while raw D1 exports contain zero plaintext national IDs.
- Resumable, hash-skipped 2-stage sync operates cleanly within Cloudflare Workers Free (`10ms` CPU, `50` subrequests) and D1 Free (`100k` writes/day).

### Trade-offs & Operational Guardrails
- Maintainers must provision and safely back up `PERSONAL_PII_KEY` (64-char hex / 32-byte key) as a Cloudflare Worker Secret in staging and production (never in `wrangler.jsonc` or Git). Losing `PERSONAL_PII_KEY` requires re-syncing `personal_records` to re-encrypt CIDs.
- Exact 13-digit CID search is supported via `cid_hmac`; partial CID substring search is intentionally unsupported to avoid plaintext storage.
- `migrations/0002_personal_registry_and_four_tier_rbac.sql` rebuilds the `users` table to expand the `role` `CHECK` constraint; migrations must be applied before deploying Workers that issue `ADMIN` roles.

## References

- Related ADRs: [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md), [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md)
- Domain & Governance Docs: [GLOSSARY.md](../../GLOSSARY.md), [AGENTS.md](../../AGENTS.md), [PRODUCT.md](../../PRODUCT.md), [DESIGN.md](../../DESIGN.md)
