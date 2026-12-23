# Project Agent Guide

This repository is **`9GotStory/3doctor-dashboard`** — a live production public health dashboard for สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง, จังหวัดแพร่) displaying multi-year NCDs, CARB, and Elderly screening dashboards plus an admin Sync Console.

- **Production Parallel-Run Baseline (`main` / tag `gas-deployed/v5.7.0`):** Google Apps Script (GAS V8) + Google Sheets (`4 fixed operational sheets + 4 per-year data sheets`) + React/Cloudflare Pages (`https://3doctor-dashboard.pages.dev`).
- **Active Migration Architecture (`v6.0.0`, [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md), Parent Spec `#12`):** Single Cloudflare Worker with Static Assets + Cloudflare D1 (`9GotStory/react-cf-d1-starter-template` baseline), motivated by upstream `uproxy-3` Thailand-only Geo-IP blocking verified in `#7`. Live GAS `@160` remains untouched in parallel until `#20` cutover completes.

Read `docs/agent-workflow.md`, `docs/agents/`, and (when present) `PRODUCT.md`, `DESIGN.md`, `GLOSSARY.md`, and `docs/adr/` on demand before making architectural, schema, auth, UI, or deployment changes.

## Repository Map

- `src/` — Modular Google Apps Script V8 backend (13 `.gs` files: `Config.gs`, `Entry.gs`, `Auth.gs`, `UserAuth.gs`, `ClientApi.gs`, `Fetch.gs`, `Excel.gs`, `Sheet.gs`, `Retry.gs`, `SyncApi.gs`, `Setup.gs`, `Utils.gs`, `Tests.gs`).
- `appsscript.json` — GAS runtime manifest (`Asia/Bangkok`, V8, explicit `oauthScopes`).
- `frontend/` — React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query v5 + Recharts 3 + SheetJS SPA, linted with Oxlint and tested with Vitest, deployed to Cloudflare Pages (`3doctor-dashboard`).
- `CLAUDE.md` — Single-line cross-platform Claude Code import adapter (`@AGENTS.md`).
- `docs/agent-workflow.md` — Read-on-demand proportional execution workflow, impact-driven 3-tier UI overlay, GAS/Cloudflare browser verification boundaries, Graceful Degradation, One Issue per Session, Two-Layer Acceptance Verification, and Manual Opt-In Global Skills Bootstrap.
- `docs/agents/` — Repository Matt Pocock agent metadata (`issue-tracker.md`, `triage-labels.md`, `domain.md`).
- `docs/archive/` — Archived legacy pre-v5.x `legacy-index.html` and historical v4.x plans with evidence-only notes (`docs/archive/README.md`).
- `docs/USER_GUIDE.md`, `docs/ADMIN_GUIDE.md`, `docs/MANUAL_TEST_PLAN.md` — Operational manuals and test procedures.
- `.github/` — Issue templates and PR template.
- `.claspignore`, `.clasp.json.example`, `.nvmrc`, `deploy.sh`, `deploy.ps1` — GAS upload filter, local clasp template, Node 26 runtime pin, and manual deploy scripts.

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
- **Global-First / Zero-Bundled Skills & artifacts**: Rely on host-level Global Skills; keep this repository strictly free of bundled local skills (`.agents/`, `.claude/skills/`, `skills-lock.json`), `.mcp.json`, and project-level hooks. Keep `.impeccable/` ignored in both `.gitignore` and `.claspignore`. Never mutate host global configurations (`~/.claude/*`, `~/.codex/*`, `~/.gemini/*`, `~/.agents/*`).
- **Secrets, PII & repository hygiene**: Never read, print, log, or commit `.env`, `.env.local`, `.env.*.local`, `.dev.vars`, `.clasp.json`, `.clasp*.json` (only `.clasp.json.example` / `.dev.vars.example` with placeholders may be tracked), `.clasprc*`, `ScriptProperties` / Cloudflare Worker Secrets (`LOGIN_PID`, `LOGIN_PASSWORD`, `OAUTH_CLIENT_SECRET`, `SYNC_RUNNER_TOKEN`, `PERSONAL_PII_KEY`), or real citizen PII/PIDs/emails/live Sheet exports. Use 100% synthetic fixtures in all tests and run `gitleaks dir . --redact=100` before committing. Never rewrite Git history or delete remote branches/tags without explicit PO authorization.
- **PDPA, RBAC, Tambon scoping & OAuth preservation invariants**: Preserve 100% of the live application architecture and security invariants:
  - Google OAuth 2.0 + PKCE (`src/worker/routes/auth.ts`, `src/client/lib/auth.ts`) and 1-hour session management.
  - Four-tier RBAC ([ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md)): `SUPER_ADMIN` (rank `4`: district-wide unmasked + `/personal` + exclusive `/sync`), `ADMIN` (rank `3`: สสอ.สอง district-wide unmasked + `/personal`, no `/sync`), `UNIT_ADMIN` (rank `2`: Tambon-scoped + masked, no `/personal`, no `/sync`), `STAFF` (rank `1`: Tambon-scoped + masked, no `/personal`, no `/sync`).
  - Tambon-based Service Unit scoping (`computeUserScope`) — `UNIT_ADMIN` and `STAFF` must only ever see Dashboard records scoped to their assigned tambon(s).
  - PDPA name/PII masking (`maskPII`, `maskName`) — never log unmasked citizen IDs, phone numbers, or protected personal fields; non-district roles (`UNIT_ADMIN`/`STAFF`) receive server-side `maskName()`.
  - Multi-year persistence & Personal Registry contracts ([ADR-0006](docs/adr/0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md) / [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md) / [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md)): Retain all synced Thai fiscal years (`2565..2650`, permanent retention including `2569` baseline). Every `budgetYear` input must pass `normalizeBudgetYear()` (fail-closed). Under v6.0.0 Workers + D1: never parse `.xlsx` inside the Workers Free (`10ms` CPU) request path (use `POST /api/sync/fetch-raw` Worker Proxy-Fetch + external parse + `content_hash` skip + atomic `sync_run_id` staging swap); never store plaintext `เลขบัตรประชาชน` in D1 (`elderly_wait_records` enforces zero-storage, while `personal_records` stores only AES-256-GCM ciphertext via `PERSONAL_PII_KEY` + masked display + HMAC-SHA-256 blind index); never store raw session tokens in D1 (always SHA-256 hex digest with `HttpOnly; Secure; SameSite=Lax` cookie + live `users.active = 1` JOIN); and preserve quality-only CI (`permissions: contents: read`, zero deploy secrets). No unrequested UI redesign or invented product requirements.
- **Cloudflare Pages & GAS deployment isolation**:
  - Frontend deploys to Cloudflare Pages (`3doctor-dashboard` / `https://3doctor-dashboard.pages.dev`); backend deploys separately to Google Apps Script via manual `clasp` workflow.
  - **GAS-first deployment order**: When deploying cross-tier API or schema changes (such as multi-year `budgetYear` endpoints), deploy the GAS backend (`./deploy.sh` / `./deploy.ps1`) **before** deploying the Cloudflare Pages frontend.
  - Never add deployment automation (`clasp push`, `clasp deploy`, `clasp redeploy`, `wrangler deploy`) or production secrets to GitHub Actions; keep CI quality-only with `permissions: contents: read`.
  - Never run `clasp push`, `clasp deploy`, `clasp redeploy`, `wrangler deploy`, or destructive Sheet operations without explicit user confirmation.
  - Respect the **Cloudflare Pages Pre-Push/Pre-Merge Gate**: do not push or merge governance/non-frontend changes to `main` until Build Watch Paths are confirmed not to trigger Production Cloudflare Pages deployment.
- **Generated directories & workspace boundaries**: Do not manually edit `node_modules/` or `frontend/dist/`. Keep `frontend/` free of GAS backend imports and `src/*.gs` free of DOM, React, or Node.js globals.

## Verification (Active Offline Gate)

Runtime is pinned to **Node.js 26** (`.nvmrc`) and **npm 11**.

Dependency installation is strictly separated from network-isolated verification:

```bash
# 1. Dependency installation (online, once or when frontend/package-lock.json changes)
npm --prefix frontend ci

# 2. Unified offline verification gate (zero network calls, zero GAS credentials)
npm run verify

# 3. Secret scan (separate from PDPA/synthetic data verifier; must report 0 leaks)
gitleaks dir . --redact=100
```

`npm run verify` executes:
- `npm run verify:governance` — governance hygiene (`CLAUDE.md`, zero bundled skills/hooks/MCP, untracked `.clasp.json`, `.impeccable/` ignore rules, quality-only CI) + separate PDPA / synthetic data / artifact compliance (`npm run verify:pdpa`).
- `npm run verify:claspignore` — offline upload manifest check confirming strictly `appsscript.json` + 13 `src/*.gs` files (zero remote calls, never `clasp push`).
- `npm run verify:gas` — static UTF-8/BOM/Mojibake/syntax check + Node VM GAS 4-seam offline harness (`runAllTests()`, PKCE crypto, AuthZ/RBAC/Tambon/PDPA fakes, fail-fast `UrlFetchApp`/`DriveApp`/`ScriptApp` stubs).
- `npm run verify:deploy-guards` — positive and negative mock-command tests for fail-closed `deploy.sh` / `deploy.ps1` guards.
- `npm run verify:frontend` — `oxlint`, `tsc -b --noEmit`, `vitest run`, and offline `vite build` (`VITE_API_URL=https://offline.invalid/exec`).

Targeted checks:

- **Single frontend test file:** `cd frontend && npx vitest run src/path/to/file.test.ts`
- **Single GAS seam test file:** `node --test tests/gas/seam-c-authz-scoping-pdpa.test.mjs`
- **Full Git history secret scan (milestone acceptance):** `gitleaks git . --redact=100`

## Agent Skills Configuration

### Issue tracker

**GitHub Issues is the sole SSOT** via `gh` CLI (mandatory target repository verification, explicit `--repo` targeting, native `--parent` and `--blocked-by`, **no `.scratch/` fallback**). See [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md).

### Triage labels

Five canonical Matt Pocock triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), with no automatic remote label creation during setup. See [docs/agents/triage-labels.md](docs/agents/triage-labels.md).

### Domain docs

Single-context layout using root `GLOSSARY.md` and `docs/adr/` (read on demand when present). See [docs/agents/domain.md](docs/agents/domain.md).
