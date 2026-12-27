# ADR-0007: Migrate Backend, Sync & Persistence from GAS/Google Sheets to Cloudflare Workers + D1

- **Status:** Accepted. Name masking for unit roles superseded by [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md)
- **Date:** 2026-12-16
- **Scope:** Full-Stack Architecture (`src/worker/`, `src/client/`, `src/shared/`, `migrations/`), Sync Pipeline, Security, Persistence, Operations
- **Amended by:** [ADR-0027](0027-keep-every-column-the-source-sends.md) (the elderly lists store the national ID in the masked form that the source sends; a full number is still never stored)

---

## Context

> _Contradicts [ADR-0001](0001-react-cloudflare-frontend-and-gas-sheets-backend.md) (Decoupled React/Cloudflare Pages Frontend and GAS/Google Sheets Backend), [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md) (GAS `ANYONE_ANONYMOUS` / `CacheService` / `USERS` Sheet backing store only), [ADR-0003](0003-offline-verification-gate-and-gas-testing-seams.md) (GAS 4-Seam Node VM harness), [ADR-0005](0005-governance-isolation-and-deployment-guards.md) (`.claspignore` / `deploy.sh` / Cloudflare Pages Build Watch Paths only — quality-only CI is preserved), and [ADR-0006](0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md) (per-year Google Sheets persistence only — fiscal year rules & CI4 CSRF protocol are preserved), but worth reopening because upstream Geo-IP blocking permanently broke Google Apps Script syncing._

Following rollout of multi-year fiscal year support and CodeIgniter 4 CSRF rotation (`v5.7.0`, GAS `@160`, GitHub Issue `#7`), live production testing on `2026-12-15` confirmed a fifth upstream infrastructure blocker: **`https://3doctor.hss.moph.go.th`** (`96.30.64.152`, Symphony Communication TH, behind `Via: 1.1 ... uproxy-3`) enforces a Thailand-only Geo-IP firewall that silently drops packets from non-Thailand egress IPs:

| Source / Edge PoP | `GET /main/login` Result | Latency |
| --- | --- | --- |
| Thailand workstation (`curl`) | `HTTP 200 OK` (`3doctor_ci4_session` + CSRF) | `0.175s` |
| Cloudflare Worker @ `colo: "BKK"` | `HTTP 200 OK` (`hasCi4Session: true`) | `0.760s` |
| Cloudflare Worker @ `colo: "DFW"` | `HTTP 502` (`AbortError` timeout) | `15s` (dropped) |
| Google Apps Script `UrlFetchApp` | `Address unavailable` (`ที่อยู่ไม่พร้อมใช้งาน`) | `50s` (dropped) |

Because Google Apps Script executes from non-Thailand Google Cloud regions with no region-pinning option, automated and manual syncing from GAS is structurally impossible. Meanwhile, สสอ.สอง operates on a zero commercial infrastructure budget (Cloudflare Workers Free + D1 Free), which imposes two hard runtime constraints:

1. **Workers Cron Triggers do not guarantee `colo: "BKK"`** (often routing to `DFW`/`IAD`/`SIN` and getting dropped by `uproxy-3`).
2. **Workers Free enforces a `10ms` CPU time limit per request**, `50` subrequests/request, `50` D1 queries/invocation (`db.batch()` counts as 1 query), `100` bound parameters/statement, and `100,000` D1 row writes/day — making in-Worker `.xlsx` decompression/parsing of large `ELDERLY_OK` exports unsafe on Free Tier.

## Decision

Migrate `9GotStory/3doctor-dashboard` in-place (on release branch `feat/cloudflare-workers-d1-migration` / `v6.0.0`, keeping GAS `@160` at tag `gas-deployed/v5.7.0` running live in parallel until production cutover) from Google Apps Script + Google Sheets to a **Single Cloudflare Worker with Static Assets + Cloudflare D1** modeled on `9GotStory/react-cf-d1-starter-template`, preserving 100% of domain, security, PDPA, and multi-year invariants:

### 1. Single Worker with Static Assets & Starter Toolchain
- Serve both the React 19 SPA (`src/client/`) and Hono JSON API (`src/worker/`, `/api/*`) from one Cloudflare Worker (`wrangler.jsonc` `assets.run_worker_first: ["/api/*"]`, `not_found_handling: "single-page-application"`).
- Adopt the `react-cf-d1-starter-template` toolchain: `pnpm`, `Vite 8` + `@cloudflare/vite-plugin`, `Hono 4` + `Zod 4`, parameterized raw SQL + native Wrangler D1 migrations (`migrations/*.sql`), `ESLint`, `Prettier`, `@cloudflare/vitest-plugin` (Miniflare + real local D1), `wrangler types`, and `scripts/deployment-preflight.mjs`.
- Define `local` (dummy D1 ID `00000000-0000-0000-0000-000000000000`), `env.staging`, and `env.production` in `wrangler.jsonc`. Preserve **ADR-0005 quality-only CI** (`permissions: contents: read`, zero Cloudflare deploy secrets in GitHub Actions); staging and production deploys remain manual local maintainer operations (`pnpm verify` → `pnpm preflight:<env>` → `wrangler d1 migrations apply` → `wrangler deploy --env <env>`).

### 2. Hybrid `colo: "BKK"` Sync — Worker Proxy-Fetch + External Parse & Chunked Atomic Ingest
- **Manual Sync (Sync Console):** `SUPER_ADMIN` browser in Thailand invokes `POST /api/sync/fetch-raw` (Cloudflare Anycast routes to `colo: "BKK"`). The Worker uses Worker Secrets (`LOGIN_PID`, `LOGIN_PASSWORD`) to execute CodeIgniter 4 login (`3doctor_ci4_session` → `ci_session` → `*session*`) + `GET /main/csrf/refresh` + export `POST` (`report_budget`/`bgYear` + `csrf_test_name`) + per-response `Set-Cookie` rotation + `GET /main/generate_excel`, streaming raw `.xlsx` bytes back (`< 2ms` CPU) with `X-CF-Colo` and `X-Upstream-FileName` headers.
- **External Parse, Content-Hash Skip & Atomic Staging Swap:** The caller parses `.xlsx` via shared `src/shared/excel-parser.ts` (SheetJS), computes a deterministic SHA-256 `content_hash`, calls `POST /api/sync/touch` to skip unchanged D1 rewrites (`1` row write instead of rewriting thousands), or uploads ~250-row chunks (`POST /api/sync/stage` → `POST /api/sync/chunk` → `POST /api/sync/commit`). Each commit atomically flips `sync_meta.active_run_id` to the newly staged `sync_run_id` and prunes superseded runs; failures invoke `POST /api/sync/abort`, leaving previously committed data 100% intact.
- **Scheduled Auto-Sync (6-Hour + Oct-1 Rollover):** A Thailand workstation/mini-PC/VPS runs `scripts/th-sync-runner.mjs` on a 6-hour OS schedule authenticating with a rotatable `SYNC_RUNNER_TOKEN` (`Authorization: Bearer`, verified via `crypto.subtle.timingSafeEqual`). Calling the Worker from Thailand routes through `colo: "BKK"` automatically without running a proxy server and without storing MOPH credentials on the cron host.
  - _Amended by `#61`: the sync runs daily at 08:00 ICT from a separate Sync Checkout, with hourly retries and a desktop alert (`scripts/systemd/`)._

### 3. Cloudflare D1 Persistence, PDPA Data Minimization & Legacy `2569` Migration
- Replace the 4 fixed + 4 per-year Google Sheets with 11 D1 tables (`users`, `units`, `audit_log`, `oauth_states`, `sessions`, `sync_meta`, `sync_runs`, `ncds_records`, `carb_records`, `elderly_wait_records`, `elderly_ok_records`) partitioned by `budget_year` (`2565..2650`, permanent retention of all synced fiscal years) and `sync_run_id`.
- Normalize `elderly_ok_records` into relational columns (`tambon`, `prefix`, `full_name`, `birth_year_be`, `summary_result`, `screener`, `dim1`..`dim9`) so `aggregateScreened()` and 50-row pagination run in pure SQL (`< 2ms` CPU).
  - _Amended by `#27`: the 4 dataset tables are `WITHOUT ROWID` tables clustered on `(sync_run_id, tambon, row_index)` with no secondary index (`migrations/0005_cluster_dataset_tables.sql`). D1 counts one row written per index entry, and every sync rewrites a whole module, so the original `UNIQUE (sync_run_id, row_index)` and secondary indexes cost 3–5 writes per row. District-wide `ORDER BY row_index` reads now sort instead of using an index._
- **PDPA Data Minimization:** Strip `เลขบัตรประชาชน` from `ELDERLY_WAIT` in `src/shared/excel-parser.ts` and reject/strip it in Worker ingest Zod validation so raw Thai national IDs are never stored in D1.
- **Legacy Migration & Phased Admin Ops:** Provide a local-only `scripts/import-legacy-sheets.mjs` script (reads admin-exported Sheets files locally; zero PII committed) to seed `users`, `units`, and the `2569` historical baseline. Phase 1 manages `users`/`units` via local SQL/Wrangler CLI scripts; Phase 2 (separate future Spec) will add a `SUPER_ADMIN`-only `/admin` UI after Tier 2 PO Design Approval per [ADR-0004](0004-global-first-multi-agent-and-frontend-design-baseline.md).

### 4. Same-Origin REST Auth, Instant Revocation & Security Parity
- Preserve 100% of Google OAuth 2.0 + PKCE (S256) + CSRF `state`, 3-tier RBAC (`SUPER_ADMIN` / `UNIT_ADMIN` / `STAFF`), fail-closed Tambon Scoping (`['__NO_TAMBON__']`), server-side PDPA `maskName()` across the exact whitelist (`ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, `อสม.รับผิดชอบ`), `maskPII()` log scrubbing, and `audit_log`.
- Replace `?token=` / `sessionStorage` / `text/plain` POST with RESTful `/api/*` and **`HttpOnly; Secure; SameSite=Lax` session cookies** (SHA-256 hashed in D1 `sessions`, 1-hour rolling TTL), Origin/Referer + `X-Requested-With: 3doctor-spa` CSRF protection on state-changing routes, and `INNER JOIN users ON users.email = sessions.user_email AND users.active = 1` on every authenticated request so disabling a user takes effect immediately.

## Alternatives Considered

- **Option A — Upgrade to Workers Paid ($5/mo) + In-Worker `.xlsx` Parsing + Thai Proxy VPS:** Rejected because it violates the zero commercial infrastructure budget and still requires maintaining an external Thailand egress proxy for Workers Cron Triggers.
- **Option B — Pure In-Worker `.xlsx` Parsing on Workers Free:** Rejected due to high risk of hitting the `10ms` CPU limit (Error 1102) on `ELDERLY_OK` exports.
- **Option C — Keep Cloudflare Pages + Separate API Worker:** Rejected because a Single Worker with Static Assets eliminates CORS complexity, removes dual-pipeline deployment drift, and matches `9GotStory/react-cf-d1-starter-template` 1:1.
- **Option D — Store MOPH credentials directly on the Thailand cron host:** Rejected to keep `LOGIN_PID` and `LOGIN_PASSWORD` centralized strictly inside Cloudflare Worker Secrets.

## Consequences

### Positive
- Permanently resolves upstream `uproxy-3` Geo-IP drops while staying strictly on Cloudflare Free Tier (`$0/month`).
- Eliminates GAS `20–30s` cold starts, `CacheService` 100KB limits, Google Drive temp-file conversion fragility, and `ANYONE_ANONYMOUS` compromises.
- Stronger security & PDPA posture: `HttpOnly` cookies, SHA-256 hashed sessions, instant user revocation, and zero storage of `เลขบัตรประชาชน`.
- Real offline SQLite/D1 integration testing via `@cloudflare/vitest-plugin` (Miniflare) in `pnpm verify`.

### Negative / Trade-offs
- Automated 6-hour sync depends on a lightweight Thailand-side scheduler (`scripts/th-sync-runner.mjs`) triggering the Worker; if that host is offline, `SUPER_ADMIN` can trigger Manual Sync from Sync Console at any time.
- Moving `USERS`, `UNITS`, and `AUDIT_LOG` out of Google Sheets removes spreadsheet-based editing until the Phase 2 `/admin` UI is delivered (mitigated in Phase 1 by documented Wrangler CLI helper scripts).
- Production URL moves from `https://3doctor-dashboard.pages.dev` to the new Worker/custom domain, requiring a 1-time Google Cloud Console OAuth Redirect URI update (coexisting with the legacy callback during parallel-run cutover).

### Invariants & Guardrails
- **Never** parse `.xlsx` inside the Worker request path on Free Tier; keep Worker Sync routes I/O-bound (`< 10ms` CPU).
- **Never** store raw `เลขบัตรประชาชน` in D1, raw session tokens in D1 (always store SHA-256 hex digest), or `LOGIN_PID`/`LOGIN_PASSWORD`/`OAUTH_CLIENT_SECRET`/`SYNC_RUNNER_TOKEN` outside Cloudflare Worker Secrets / ignored `.dev.vars`.
- **Never** weaken `normalizeBudgetYear()` (`2565..2650`), `['__NO_TAMBON__']` fail-closed Tambon Scoping, server-side PDPA `maskName()`, or atomic `sync_run_id` staging swap.
- Keep CI strictly quality-only (`permissions: contents: read`, zero deploy tokens in GitHub Actions); never run `wrangler deploy` or remote D1 mutations without explicit user authorization.
- To challenge this ADR, flag the conflict explicitly per [docs/agents/domain.md](../agents/domain.md):
  > _Contradicts ADR-0007 (Migrate Backend, Sync & Persistence from GAS/Google Sheets to Cloudflare Workers + D1), but worth reopening because…_

## References

- GitHub Parent Spec `#12`, Sub-Issues `#13`–`#20`, and Live Network Diagnosis Issue `#7`
- Template Baseline: `9GotStory/react-cf-d1-starter-template`
- Related ADRs: [ADR-0001](0001-react-cloudflare-frontend-and-gas-sheets-backend.md), [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md), [ADR-0003](0003-offline-verification-gate-and-gas-testing-seams.md), [ADR-0004](0004-global-first-multi-agent-and-frontend-design-baseline.md), [ADR-0005](0005-governance-isolation-and-deployment-guards.md), [ADR-0006](0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md)
- Domain & Governance Docs: [GLOSSARY.md](../../GLOSSARY.md), [AGENTS.md](../../AGENTS.md), [docs/agents/domain.md](../agents/domain.md)
