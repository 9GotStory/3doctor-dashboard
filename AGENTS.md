# Project Agent Guide

This repository is **`9GotStory/3doctor-dashboard`** — a live production public health dashboard for สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง, จังหวัดแพร่) displaying multi-year Executive Overview, NCDs, CARB, and Elderly screening dashboards plus `/personal` (Personal Registry & Vulnerable-Group Analytics), `/admin` (Users, read-only Service Units with their Villages & Audit Logs), and `/sync` (Sync Console).

- **Production Architecture (`v6.x`, [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md) – [ADR-0013](docs/adr/0013-personal-analytics-and-elderly-unit-resolution.md)):** Single Cloudflare Worker with Static Assets + Cloudflare D1 (**19 tables**, `migrations/0001_init.sql` – `0016_volunteer_item_first_done.sql`) on Cloudflare Workers + D1 Paid plan. Legacy Google Apps Script `@160` + Sheets baseline is preserved strictly in git tag `gas-deployed/v5.7.0`.

Read [docs/agent-workflow.md](docs/agent-workflow.md), `docs/agents/`, and (when present) [PRODUCT.md](PRODUCT.md), [DESIGN.md](DESIGN.md), [GLOSSARY.md](GLOSSARY.md), and `docs/adr/` on demand before making architectural, schema, auth, UI, or deployment changes.

## Repository Map

- `src/client/` — React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query v5 + React Router v8 + Recharts 3 + lazy SheetJS SPA served as Cloudflare Static Assets.
- `src/worker/` — Hono 5 + Zod v4 JSON API mounted under `/api/*` (`routes/`, `repositories/`, `services/`, `middleware/`, `lib/`), tested with `@cloudflare/vitest-plugin` (Miniflare + D1).
- `src/shared/` — Isomorphic schemas, RBAC, PDPA masking, budget-year normalization, Excel & Personal Registry parsers, and AES-256-GCM/HMAC crypto shared by client, worker, and CLI scripts.
- `migrations/` — Ordered Cloudflare D1 SQL migrations (`0001_init.sql` through `0016_volunteer_item_first_done.sql`, 19 tables total).
- `scripts/` — Operational & verification scripts (`th-sync-runner.mjs`, `verify-governance.mjs`, `deployment-preflight.mjs`, `import-legacy-sheets.mjs`, `seed-song-areas-from-thaiphc.mjs`, `test-session.mjs`, `audit-dependencies.mjs`, `rollout-wizard.sh`) and the Thailand host's sync timer units (`systemd/`).
- `wrangler.jsonc` — Single Worker + Static Assets + D1 binding config (`local` dummy ID `0000...`, `env.staging`, `env.production`).
- `CLAUDE.md` — Single-line cross-platform Claude Code import adapter (`@AGENTS.md`).
- `docs/agent-workflow.md` — Read-on-demand proportional execution workflow, impact-driven 3-tier UI overlay, browser verification boundaries, Graceful Degradation, One Issue per Session, and Manual Opt-In Global Skills Bootstrap.
- `docs/agents/` — Repository Matt Pocock agent metadata (`issue-tracker.md`, `triage-labels.md`, `domain.md`).
- `docs/adr/` — Architecture Decision Records (`0001`–`0030`).
- `docs/deployment.md`, `docs/USER_GUIDE.md`, `docs/ADMIN_GUIDE.md`, `docs/MANUAL_TEST_PLAN.md` — Deployment runbooks, user/admin manuals, and test procedures.

## Quick Routing

For task-specific execution flows (New Project, New Feature, UI Redesign, Bug Fix, Refactoring, Maintenance), impact-driven UI Tier 1–3 selection (skip UI tools on non-UI work; require explicit PO Design Approval before new UI surfaces or major redesigns), advisory-only Global Design Hooks, Graceful Degradation when skills are missing, browser verification boundaries, One Issue per Session, Two-Layer Acceptance Verification, or manual opt-in Global Skills bootstrap, read [docs/agent-workflow.md](docs/agent-workflow.md) before starting work.

## Mandatory Workflow Stage Gate (Matt Pocock Pipeline)

Host-installed Matt Pocock orchestrator skills (`grill-with-docs`, `to-spec`, `to-tickets`, `implement`, `triage`, `retro`) set `disable-model-invocation: true`, so agents such as Antigravity hide them from `Available skills` unless the user invokes them as slash commands. **Never treat their absence from `Available skills` as permission to skip workflow stages.** For any large/multi-phase feature or UI Tier 2–3 change, complete every gate in order before writing production code:

1. **Grill & Domain Docs:** Run `grilling` + `domain-modeling` and record architectural decisions in `docs/adr/` (and terms in `GLOSSARY.md`).
2. **Upfront GitHub Issues (Sole SSOT):** Publish **every** planned phase/slice to GitHub Issues on `9GotStory/3doctor-dashboard` upfront (Parent Spec + Sub-issues with native `--parent`, `--blocked-by`, and triage labels from `docs/agents/triage-labels.md`) before coding — never leave later phases only in chat history.
3. **One Issue per Session & PO Approval:** Execute one unblocked issue per session; pause for explicit PO Design Approval before implementing any new UI surface (Tier 2/3).
4. **Build, Review & Gate:** Execute `tdd` → implementation → `code-review` (Standards + Spec + `web-design-guidelines` for UI) → `playwright-cli` (Tier 2/3 UI) → offline verification (`pnpm verify` + `gitleaks dir . --redact=100`) → `pr`.
5. **Graceful Degradation:** Whenever any referenced skill is unavailable or disabled on the active agent, state the gap explicitly before proceeding and execute its manual equivalent per [docs/agent-workflow.md](docs/agent-workflow.md).

## Hard Guardrails

- **Single instruction source & Claude adapter contract (`setup-matt-pocock-skills` override)**: `AGENTS.md` is the canonical single source of truth (SSOT) for Project Rules across Claude Code, Codex CLI, and Antigravity. `CLAUDE.md` must remain strictly a single-line import (`@AGENTS.md`). Whenever `setup-matt-pocock-skills` or any instruction update runs, it **must edit only `AGENTS.md` and never edit `CLAUDE.md`**.
- **Global-First / Zero-Bundled Skills & artifacts**: Rely on host-level Global Skills; keep this repository strictly free of bundled local skills (`.agents/`, `.claude/skills/`, `skills-lock.json`), `.mcp.json`, and project-level hooks. Keep `.impeccable/` and `.dev.vars` ignored in `.gitignore`. Never mutate host global configurations (`~/.claude/*`, `~/.codex/*`, `~/.gemini/*`, `~/.agents/*`).
- **Secrets, PII & repository hygiene**: Never read, print, log, or commit `.env`, `.env.local`, `.env.*.local`, `.dev.vars` (only `.dev.vars.example` with placeholders may be tracked), Cloudflare Worker Secrets (`LOGIN_PID`, `LOGIN_PASSWORD`, `OAUTH_CLIENT_SECRET`, `SYNC_RUNNER_TOKEN`, `PERSONAL_PII_KEY`), or real citizen PII/PIDs/emails/live exports. Use 100% synthetic fixtures in all tests and run `gitleaks dir . --redact=100` before committing. Never rewrite Git history or delete remote branches/tags without explicit PO authorization.
- **PDPA, RBAC, Service-Unit Scoping & OAuth preservation invariants**: Preserve 100% of the live security and privacy invariants:
  - Google OAuth 2.0 + PKCE (`src/worker/routes/auth.ts`, `src/client/lib/auth.ts`) with single-use `oauth_states` and 1-hour rolling cookie sessions (`HttpOnly; Secure; SameSite=Lax`, SHA-256 `token_hash` in D1 `sessions` + live `users.active = 1` JOIN + same-origin CSRF `X-Requested-With: 3doctor-spa`).
  - Four-tier RBAC ([ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md)): `SUPER_ADMIN` (rank `4`: district-wide unmasked + `/personal` + exclusive `/admin` & `/sync`), `ADMIN` (rank `3`: สสอ.สอง district-wide unmasked + `/personal`, no `/admin` or `/sync`), `UNIT_ADMIN` (rank `2`: Service-Unit scoped, unmasked inside that scope, no `/personal`/`/admin`/`/sync`), `STAFF` (rank `1`: service-unit staff, same scope and names as `UNIT_ADMIN`, no `/personal`/`/admin`/`/sync`).
  - **Service-Unit Scoping** ([ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md)): Every dashboard query computes scope via `resolveUserAccessScope()` and filters parameterized SQL by `tambon IN (...) AND unit_code IN (...)` (failing closed to `0` rows when no active unit is assigned and excluding `unit_code = ''` for non-district roles). For `elderly_ok_records` a non-district role is limited by `unit_code` alone, and a chosen tambon only narrows ([ADR-0023](docs/adr/0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)). A query may read other rows of the same tambon, or of a tambon that the unit's own screened rows name, only to match a person or อสม. (ADR-0018, ADR-0020, ADR-0023); those rows never enter a total, a list or a name.
  - **Source Data Is Read-Only** ([ADR-0023](docs/adr/0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)): subdistricts, service units, villages and the unit of each village belong to thaiphc; NCDs, CARB, elderly and registry data belong to the 3-doctor system. This system owns accounts, the audit log, snapshots and the record of the day on which the sync first saw each item of an อสม. done (`volunteer_item_first_done`, [ADR-0028](docs/adr/0028-two-forms-of-every-report-tab.md); no endpoint returns it). Pages may say what is missing and where to correct it, and never offer a field to correct it here.
  - **PDPA Masking & No Full National ID:** `maskPII()` redacts logs, the source-masked form included; unit users read the names of their own service unit on the report pages, so Service-Unit Scoping is what protects names ([ADR-0019](docs/adr/0019-unit-users-read-names-of-their-own-unit.md)); `masksReportNames()` alone decides server-side who gets `maskName()` output, and masks for unknown roles; the four dataset tables never hold a full national ID ([ADR-0027](docs/adr/0027-keep-every-column-the-source-sends.md)): the elderly lists keep `เลขบัตรประชาชน` only as the source masks it (8 digits and 5 X), the parser cuts a full number to that form, the Worker refuses one under any header, and a `CHECK` on both elderly tables refuses 13 digits in a row; the masked form is read only to match people, and no response, download or log ever holds it; `personal_records` stores a national ID only as AES-256-GCM ciphertext (`PERSONAL_PII_KEY`) + `cid_masked` + `cid_hmac` blind index, also one that turns up in another field (`source_fields_json`; a text column holds it cut), and no response returns `source_fields_json`.
  - **Multi-Year & Sync Contracts** ([ADR-0006](docs/adr/0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md) – [ADR-0013](docs/adr/0013-personal-analytics-and-elderly-unit-resolution.md)): Retain all synced Thai fiscal years (`2565..2650`, permanent retention). Every `budgetYear` input must pass `normalizeBudgetYear()` (fail-closed). Never parse `.xlsx` inside Worker requests (use `POST /api/sync/fetch-raw` Proxy-Fetch + external parse + `content_hash` skip + atomic `sync_run_id` staging swap). Keep `/personal` excluded from `/` Dashboard; the exceptions are counts on the NCDs and นับคาร์บ tabs, never a citizen or a registry row ([ADR-0017](docs/adr/0017-volunteer-care-counts-on-the-ncds-tab.md), [ADR-0018](docs/adr/0018-carb-tab-figures.md)), on the ภาพรวม of one service unit the main village of each อสม., nothing else ([ADR-0026](docs/adr/0026-overview-of-one-service-unit.md)), and on the elderly tab the dependency group, sex and village of a person on its lists, no other field ([ADR-0020](docs/adr/0020-elderly-tab-definitions-and-person-level-registry-use.md)). Keep analytics/overview Excel exports strictly Zero-PII aggregate-only. No unrequested UI redesign or invented product requirements.
- **Cloudflare Workers + D1 deployment isolation**:
  - Staging (`3doctor-staging`) and Production (`3doctor`) deploy manually from a maintainer workstation using **`pnpm deploy:staging`** / **`pnpm deploy:production`** (`scripts/deploy-worker.mjs`, which enforces preflight + `CLOUDFLARE_ENV=<env> pnpm build` + fail-closed `.wrangler/deploy/config.json` verification before calling `wrangler deploy`, preventing accidental `3doctor-dashboard-local` creation).
  - **Migrations-first deployment order:** Apply remote D1 migrations (`wrangler d1 migrations apply ... --env <env> --remote`) **before** deploying the Worker when schema changes exist.
  - Never add deployment automation (`wrangler deploy`) or production secrets to GitHub Actions; keep CI quality-only with `permissions: contents: read`.
  - Never run `wrangler deploy`, remote D1 mutations (`--remote`), or destructive data operations without explicit user confirmation.
  - **Only exception ([ADR-0015](docs/adr/0015-operator-issued-test-sessions.md)):** `pnpm test-session create|revoke --env staging` needs no separate confirmation. It covers this script only, `STAFF` and `UNIT_ADMIN` only, and never Production. Always finish with `revoke`, and never print or commit the browser-state file.
- **Generated directories & workspace boundaries**: Do not manually edit `node_modules/`, `dist/`, or `.wrangler/`. Keep `src/client/` free of Worker/Node globals and `src/worker/` free of DOM/React imports.

## Verification (Active Offline Gate)

Runtime is pinned to **Node.js 26** (`.nvmrc`) and **pnpm 12** (`packageManager`).

Dependency installation is strictly separated from network-isolated verification:

```bash
# 1. Dependency installation (online, once or when pnpm-lock.yaml changes)
pnpm install --frozen-lockfile

# 2. Unified offline verification gate (zero network calls, zero Cloudflare credentials)
pnpm verify

# 3. Secret scan (separate from PDPA/synthetic data verifier; must report 0 leaks)
gitleaks dir . --redact=100
```

`node scripts/audit-dependencies.mjs` checks production dependencies for known vulnerabilities. It needs the network, so it runs in its own CI workflow (`audit.yml`) and must stay out of `pnpm verify`.

`pnpm verify` executes:
- `pnpm verify:governance` — governance hygiene (`CLAUDE.md`, zero bundled skills/hooks/MCP, untracked `.dev.vars`, `.impeccable/` ignore rules, `wrangler.jsonc` invariants, quality-only CI) + separate PDPA / synthetic data / artifact compliance (`pnpm verify:pdpa`).
- `pnpm typecheck` — `tsc --noEmit` across `tsconfig.client.json`, `tsconfig.worker.json`, and `tsconfig.node.json`.
- `pnpm lint` — ESLint across the full repository.
- `pnpm format:check` — Prettier formatting check.
- `pnpm test` — `pnpm test:client` (JSDOM + RTL + shared/script tests) and `pnpm test:worker` (`@cloudflare/vitest-plugin` Miniflare + D1 integration suites).
- `pnpm build` — Offline Vite + Cloudflare Worker + client production bundle build.

Targeted checks:

- **Single client test file:** `pnpm exec vitest run --config vitest.client.config.ts src/client/path/to/file.test.tsx`
- **Single worker test file:** `pnpm exec vitest run --config vitest.worker.config.ts src/worker/path/to/file.test.ts`
- **Full Git history secret scan (milestone acceptance):** `gitleaks git . --redact=100`

## Agent Skills Configuration

### Issue tracker

**GitHub Issues is the sole SSOT** via `gh` CLI (mandatory target repository verification, explicit `--repo` targeting, native `--parent` and `--blocked-by`, **no `.scratch/` fallback**). See [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md).

### Triage labels

Five canonical Matt Pocock triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), with no automatic remote label creation during setup. See [docs/agents/triage-labels.md](docs/agents/triage-labels.md).

### Domain docs

Single-context layout using root `GLOSSARY.md` and `docs/adr/` (read on demand when present). See [docs/agents/domain.md](docs/agents/domain.md).
