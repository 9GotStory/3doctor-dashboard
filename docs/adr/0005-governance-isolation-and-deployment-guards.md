# ADR-0005: Governance Isolation, Upload Manifest Hygiene & Fail-Closed Deployment Guards

- **Status:** Amended by [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md) (`.claspignore` / `deploy.sh` / Pages Build Watch Paths replaced by `wrangler.jsonc` + `deployment-preflight.mjs` in v6.0.0; quality-only CI with `permissions: contents: read` and zero deploy secrets preserved)
- **Date:** 2026-12-14
- **Scope:** Deployment Safety, Cloudflare Pages, GAS `clasp`, CI/CD, Secrets Hygiene

---

## Context

Governance documentation, agent metadata, test harnesses, and frontend changes coexist in one repository alongside a live production Google Apps Script backend (`src/*.gs` + `appsscript.json`) and a live Cloudflare Pages frontend (`3doctor-dashboard` → `https://3doctor-dashboard.pages.dev`). Before Governance Track remediation (`#2`), four operational hazards existed:

1. **Unscoped Cloudflare Pages auto-deployments:** Git integration on `main` triggered Production Cloudflare Pages builds even on backend-only or governance commits because Build Watch Paths were not scoped.
2. **GAS upload surface risk:** Adding governance Markdown files, GitHub templates, scripts, or untracked `.impeccable/` artifacts could accidentally be pushed to Apps Script without an explicit `.claspignore` boundary.
3. **Secrets & `.clasp.json` tracking:** A broken inline comment in `.gitignore` caused `.clasp.json` (containing live script/project IDs) to be tracked in Git, and `frontend/.env.example` held real values rather than placeholders.
4. **Fail-open manual GAS deploy scripts:** `deploy.sh` and `deploy.ps1` prompt `Continue anyway? (y/N)` when `clasp run runAllTests` fails or is unavailable, allowing broken code to be pushed and redeployed to production without a verifiable baseline diff.

## Decision

Enforce **strict isolation between governance, frontend, CI, and production deployments** through five controls:

### 1. Strict `.claspignore` Upload Manifest (Active — T1 `#3`)
- `.claspignore` excludes `frontend/**`, `docs/**`, `**/*.md`, `.github/**`, `.impeccable/**`, `scripts/**`, `tests/**`, `deploy.sh`, `deploy.ps1`, `.clasp*.json`, `.env*`, legacy HTML files, and local `.js` pull duplicates.
- Verified offline via `@google/clasp` (`clasp status --json`, zero remote calls, never `clasp push`): the GAS upload manifest must contain **strictly 14 files** — `appsscript.json` plus the 13 `src/*.gs` files.

### 2. Cloudflare Pages Build Watch Paths & Pre-Push/Pre-Merge Gate (Active)
- Production frontend deploys exclusively from `frontend/` to Cloudflare Pages project `3doctor-dashboard` (`https://3doctor-dashboard.pages.dev`).
- Approved Build Watch Paths scoping:
  - **Include:** `frontend/**`
  - **Exclude:** `frontend/.env.example`, `frontend/README.md`, `frontend/**/*.test.*`, `frontend/**/*.spec.*`
- **Pre-Push / Pre-Merge Gate:** Governance or non-frontend PRs/commits must not be pushed or merged to `main` unless Build Watch Paths are confirmed not to trigger unintended Production Cloudflare Pages deployments. Any Cloudflare dashboard configuration change requires separate explicit PO approval.

### 3. Lean Quality-Only CI (Scheduled for T3 `#5`)
- GitHub Actions workflow (`.github/workflows/ci.yml`) will run strictly offline quality checks with `permissions: contents: read`, separating dependency installation (`npm --prefix frontend ci`) from verification (`npm run verify`).
- **Never** add `clasp push`, `clasp deploy`, `clasp redeploy`, `wrangler deploy`, or production secrets (`LOGIN_PID`, `LOGIN_PASSWORD`, `OAUTH_CLIENT_SECRET`, `.clasprc.json`) to GitHub Actions.

### 4. Fail-Closed Manual GAS Deployment Guards (Scheduled for T3 `#5`)
- Production GAS deployments remain manual human-initiated operations (`deploy.sh` / `deploy.ps1` or explicit `clasp` commands) requiring explicit user authorization.
- In T3 (`#5`), `deploy.sh` and `deploy.ps1` will be hardened to:
  1. Run offline verification and **abort immediately (exit non-zero)** on any failure — **removing the `Continue anyway? (y/N)` bypass prompt**.
  2. Diff against a **verifiable Last Deployed Baseline** (not merely `HEAD~1`).
  3. **Not** treat changes to `src/Tests.gs` alone as a reason to deploy production GAS.

### 5. Repository & Secrets Hygiene (Active — T1 `#3`)
- `.gitignore` ignores `.clasp*.json` (with `!.clasp.json.example` placeholder template), `.clasprc*`, `.env` / `.env.local` / `.env.*.local` / `*.secret` (with `!.env.example`), and `.impeccable/`. Local `.clasp.json` is untracked (`git rm --cached`) while preserved on developer machines.
- `gitleaks dir . --redact=100` (and `gitleaks git . --redact=100` at milestone acceptance) must report **0 leaks**.
- **History & branch preservation:** Never rewrite Git history or delete remote branches/tags without explicit PO authorization (the stale `origin/feature/unit-performance-charts` branch was removed with explicit PO approval after Governance Track `#2` completion).

## Alternatives Considered

- **Option A — Automate `clasp push` + `clasp redeploy` from GitHub Actions on merge to `main`:** Rejected because it requires storing Google OAuth refresh credentials in CI secrets and removes human verification before mutating live government Sheets/Apps Script deployments.
- **Option B — Split frontend and GAS backend into two separate Git repositories:** Rejected to preserve atomic visibility into API contract changes (`Entry.gs`/`ClientApi.gs` ↔ `frontend/src/types/api.ts`) and keep operational overhead low for a small district public health team.

## Consequences

### Positive
- Governance, ADR, and documentation updates cannot accidentally break or redeploy live Cloudflare Pages or Apps Script production environments.
- Zero production secrets ever live in Git history or GitHub Actions.
- Offline `.claspignore` verification guarantees Apps Script stays lean (14 files exactly).

### Negative / Trade-offs
- GAS backend updates require an authorized maintainer to run manual `clasp` deployment steps locally after passing offline checks.
- Developers must maintain `.clasp.json` locally from `.clasp.json.example` (never tracked in Git).

### Invariants & Guardrails
- Never run `clasp push`, `clasp deploy`, `clasp redeploy`, `wrangler deploy`, or destructive Sheet operations without explicit user confirmation.
- Keep `permissions: contents: read` and zero deployment automation in CI.
- Verify `.claspignore` manifest (14 files) whenever root or GAS files change.

## References

- [.claspignore](../../.claspignore), [.gitignore](../../.gitignore), [.clasp.json.example](../../.clasp.json.example)
- [deploy.sh](../../deploy.sh), [deploy.ps1](../../deploy.ps1)
- [AGENTS.md](../../AGENTS.md), Parent Spec `#2`, T1 `#3`, T3 `#5`
