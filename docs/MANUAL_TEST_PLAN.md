# 🧪 Manual + Automated Test Plan — 3Doctor Dashboard (v6.0.0)

> **Last updated:** 2026-12-21 (Synced with v6.0.0 Cloudflare Workers + Static Assets + D1 Architecture, [ADR-0007](adr/0007-cloudflare-workers-d1-single-worker-migration.md))
> **Legacy Parallel-Run Baseline:** GAS `@160` (`gas-deployed/v5.7.0`) + `https://3doctor-dashboard.pages.dev`

---

## 📋 Test Categories

| Category | When | How |
|---|---|---|
| **Offline Verification Gate** | Every PR / commit / pre-deploy | `pnpm verify` + `gitleaks dir . --redact=100` |
| **Client & Shared Vitest Suite** | Every PR / client or shared change | `pnpm test:client` (jsdom + shared domain + CLI runner/importer tests) |
| **Worker + Miniflare D1 Integration Suite** | Every PR / worker or SQL change | `pnpm test:worker` (`@cloudflare/vitest-plugin`, real local SQLite D1 migrations) |
| **Deployment Preflight** | Before any Staging/Prod deploy | `pnpm preflight:staging` / `pnpm preflight:production` |
| **Offline Browser QA (Desktop + Mobile)** | After UI/client changes | `playwright-cli` against local `pnpm dev` + seeded local Miniflare D1 (`pnpm db:reset:local && pnpm db:seed:local`) |
| **Live Staging / Production Verification** | Human-authorized rollout only (#20) | Live `colo: "BKK"` health check, Google OAuth PKCE, instant revocation, Sync Console & `scripts/th-sync-runner.mjs` |

---

## 🤖 Unified Offline Verification Gate (`pnpm verify`)

รันแบบ **100% offline** (แยกขั้น `pnpm install --frozen-lockfile` ออกจาก `pnpm verify`, ไม่ใช้ Cloudflare credentials, OAuth secrets หรือข้อมูลจริง):

```bash
# 1. Dependency installation (online, once or when pnpm-lock.yaml changes)
pnpm install --frozen-lockfile

# 2. Unified offline verification gate
pnpm verify

# 3. Separate secret scans (must report 0 leaks)
gitleaks dir . --redact=100
gitleaks git . --redact=100
```

| Step in `pnpm verify` | What it verifies |
|---|---|
| `pnpm verify:governance` | Phase 1 Governance hygiene (`CLAUDE.md === @AGENTS.md`, zero bundled skills/hooks/MCP, untracked `.dev.vars`/`.clasp*.json`, `.impeccable/` ignore, `.nvmrc=26`, `wrangler.jsonc` local dummy ID & `assets.run_worker_first: ["/api/*"]`, quality-only CI `permissions: contents: read`) + Phase 2 PDPA / synthetic fixture / D1 schema compliance (`pnpm verify:pdpa`) |
| `pnpm typecheck` | Strict TypeScript (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`) across `tsconfig.client.json`, `tsconfig.worker.json`, and `tsconfig.node.json` |
| `pnpm lint` | ESLint 10 + React 19 hooks rules + `no-restricted-imports` guardrails preventing Worker/shared modules from pulling SheetJS (`xlsx`) or React |
| `pnpm format:check` | Prettier code style compliance |
| `pnpm test:client` | Client SPA tests (`App.test.tsx`, `api.test.ts`, `auth.test.ts`, `sync-client.test.ts`, `sync-console-page.test.tsx`, `ncds/carb/elderly/budget-year` utils), shared domain tests (`auth`, `budget-year`, `pdpa`, `excel-parser`, Zod v4 `schemas`), and CLI script tests (`deployment-preflight`, `th-sync-runner`, `import-legacy-sheets`) |
| `pnpm test:worker` | Real Miniflare + D1 (`migrations/0001_init.sql`) integration tests covering `/api/health`, Google OAuth PKCE + HttpOnly cookies + instant revocation + CSRF, SQL Tambon scoping + PDPA masking + SQL aggregation/pagination, and Worker Sync Proxy + chunked atomic ingest + abort rollback |
| `pnpm build` | Dual Vite 8 production build (`dist/3doctor_dashboard_local/` Worker bundle without SheetJS + code-split `dist/client/` SPA chunks with lazy SheetJS) |

---

## 👤 Offline & Live Browser UI Verification (`playwright-cli`)

### Prerequisites (Local Synthetic Miniflare D1)

```bash
pnpm db:reset:local && pnpm db:seed:local
pnpm dev --host 127.0.0.1 --port 5173
```

### A — Authentication, RBAC & Dashboard (`/login`, `/auth/callback`, `/`)

| ID | Test | Steps | Expected |
|---|---|---|---|
| A1 | Unauthenticated redirect | Open `/` without session cookie | Redirects cleanly to `/login` in ready state (no GAS warmup); zero unexpected console errors |
| A2 | `5 บทบาท NCDs` tab | Login as `SUPER_ADMIN`, select `2569` | Total, `updatedAt`, 6 KPI cards, bar chart, unit performance heatmap, table, and `.xlsx` export (`ncds_2569_*.xlsx`) work |
| A3 | `นับคาร์บ` tab | Switch to `นับคาร์บ` tab | 2 KPI cards, horizontal bar chart, heatmap, table, and `.xlsx` export (`carb_2569_*.xlsx`) work |
| A4 | `คัดกรองผู้สูงอายุ` wait & screened | Switch to `คัดกรองผู้สูงอายุ` → Overview / `รอคัดกรอง` / `คัดกรองแล้ว` | Overview KPIs + 3 charts render; `รอคัดกรอง` sorts/searches; `คัดกรองแล้ว` filters `ปกติ`/`เสี่ยง` server-side via D1 SQL and exports `elderly_screened_2569_*.xlsx` |
| A5 | Fiscal year & Tambon multi-select | Switch `เลือกปีงบประมาณ` & select ≥ 2 `ตำบล` | Dynamic header year updates; multi-tambon comparison chart renders when ≥ 2 selected; `ล้างตัวกรอง` resets cleanly |
| A6 | Logout | Click `ออกจากระบบ` | Calls `POST /api/auth/logout`, clears `HttpOnly` session cookie + TanStack Query cache, navigates to `/login` |

### B — Sync Console (`/sync`, `SUPER_ADMIN` only)

| ID | Test | Steps | Expected |
|---|---|---|---|
| B1 | AuthZ guard | Login as `STAFF` / `UNIT_ADMIN` and navigate to `/sync` | Redirected to `/`; `Sync Console` button hidden in header; API `/api/sync/*` returns `403` |
| B2 | Full Sync & `X-CF-Colo` | As `SUPER_ADMIN` on `/sync`, click `NCDs` | Calls `POST /api/sync/fetch-raw`, streams `colo=BKK` (or `local`), lazy-loads SheetJS, strips `เลขบัตรประชาชน`, stages/chunks/commits into D1, invalidates dashboard caches |
| B3 | Content-hash skip | Click `NCDs` again with unchanged workbook | `POST /api/sync/touch` returns `skipped: true`; logs `ข้ามการเขียน D1` (1 D1 row write) |
| B4 | Mid-sync failure rollback | Inject error during `/api/sync/chunk` | Calls `POST /api/sync/abort`; previously committed active data remains 100% intact |

### C — Mobile Responsive (`390×844` / `375×667`) & Desktop (`1440×900`)

Verify after any UI change in `src/client/`:

| ID | Test | Steps | Expected |
|---|---|---|---|
| D1 | Dashboard tabs & zero overflow | Open `/` at `390×844` | `documentElement.scrollWidth <= window.innerWidth`; 3 tabs fit without page horizontal scroll |
| D2 | Wide table → card list | NCDs & CARB at `390×844` | `MobileCardList` renders stacked cards with wrapped status chips |
| D3 | Narrow table sticky col | Elderly → `รอ` / `แล้ว` at `390×844` | Compact sub-tab labels (`รอ (N)` / `แล้ว (N)`); horizontal table scroll with sticky `ชื่อ-นามสกุล` column |
| D4 | Charts & touch targets | Mobile viewport across all tabs | Charts adapt height (`useIsMobile`); native `<select>` uses `h-10 sm:h-9 text-base sm:text-sm` (≥40px touch target, prevents iOS zoom) |
| D5 | Sync Console & Login mobile | Open `/sync` & `/login` at `390×844` | Zero horizontal overflow; 2×2 module button grid; scrollable dark `Terminal` |

> **Verified 2026-12-20 (`playwright-cli` against local Vite + Miniflare D1):** All 23 assertions across A1–A6, B1–B3, D1–D5, and STAFF PDPA masking passed with `0px` mobile overflow.

---

## 🎯 Access Scoping, Instant Revocation & PDPA Verification

### Automated Offline Coverage (`pnpm test`)
- `src/shared/auth.test.ts` & `src/shared/pdpa.test.ts` — RBAC ranks, email normalization, fail-closed `['__NO_TAMBON__']`, `maskName()`, `maskPII()`.
- `src/shared/excel-parser.test.ts` — unconditional stripping of `เลขบัตรประชาชน`, BE birth-year conversion, canonical SHA-256 `contentHash`.
- `src/worker/middleware/auth.test.ts`, `src/worker/routes/auth.test.ts`, `src/worker/routes/dashboard.test.ts`, `src/worker/routes/sync.test.ts` — live `users.active = 1` instant revocation, CSRF `X-Requested-With: 3doctor-spa` + Origin/Referer checks, SQL Tambon scoping, server-side PDPA masking, and D1 `CHECK` rejection of `เลขบัตรประชาชน`.

### Live Staging / Production Checklist (Authorized Rollout Only — `#20`)
1. `curl -fsS https://<worker-domain>/api/health` → confirm `{"ok":true,"env":"<env>","database":"connected","colo":"BKK"}`.
2. Login via Google OAuth + PKCE as `SUPER_ADMIN`, `UNIT_ADMIN`, and `STAFF`:
   - `SUPER_ADMIN`: `Admin` badge, no `PDPA` badge, full unmasked district-wide data, `/sync` accessible.
   - `UNIT_ADMIN` / `STAFF`: role badge + `PDPA` badge, no `Sync Console` button, `/sync` redirects to `/`, Network JSON responses contain masked names (`ทด** หน**`) and only assigned `ตำบล`.
3. **Instant Revocation:** Update `users.active = 0` in D1 → user's next request immediately returns `401` and redirects to `/login`.
4. **Zero National IDs in D1:** Verify `SELECT COUNT(*) FROM elderly_wait_records WHERE instr(record_json, 'เลขบัตรประชาชน') > 0;` returns `0`.
5. **Live `colo: "BKK"` Auto-Sync Runner:** Run `WORKER_URL=https://<worker-domain> SYNC_RUNNER_TOKEN=<token> node scripts/th-sync-runner.mjs --module ALL` from Thailand host and verify `colo=BKK` and committed row counts in `sync_runs`.

---

## 📚 Related Docs

- [docs/deployment.md](deployment.md) — Cloudflare D1 provisioning, secrets, legacy `2569` import, deploy & cron runbook
- [scripts/rollout-wizard.sh](../scripts/rollout-wizard.sh) — Interactive Rollout Wizard for `#20`
- [docs/ADMIN_GUIDE.md](ADMIN_GUIDE.md) & [docs/USER_GUIDE.md](USER_GUIDE.md) — Operational manuals
- [AGENTS.md](../AGENTS.md) & [docs/agent-workflow.md](agent-workflow.md) — Governance guardrails & browser QA boundaries
- [PRODUCT.md](../PRODUCT.md) | [DESIGN.md](../DESIGN.md) | [GLOSSARY.md](../GLOSSARY.md) | [ADR-0007](adr/0007-cloudflare-workers-d1-single-worker-migration.md)
