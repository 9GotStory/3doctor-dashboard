# Execution Workflow & Frontend Design Overlay

Read-on-demand playbook for executing engineering and UI tasks proportionally across **Claude Code**, **Codex CLI**, and **Antigravity**, aligned with `9GotStory/react-gas-starter-template@b7697c3` and `9GotStory/fedora-handbook@d23232d` (`v1.3.1`). Skills listed here are **supportive tools, not rigid mandatory ceremony** — scale workflow depth to actual scope, complexity, and risk.

## 3-Layer Governance Separation

1. **Layer 1 — Global Workstation Baseline (Host Level, Read-Only):** User-managed global configs, skills, and advisory hooks under `~/.claude/*`, `~/.codex/*`, `~/.gemini/*`, and `~/.agents/*`. Never mutated by repository tasks.
2. **Layer 2 — Project Rules SSOT:** Root [AGENTS.md](../AGENTS.md) plus single-line [CLAUDE.md](../CLAUDE.md) (`@AGENTS.md`).
3. **Layer 3 — Read-on-Demand Workflow & Domain/Design Docs:** This playbook, `docs/agents/*`, and (when present) `PRODUCT.md`, `DESIGN.md`, `GLOSSARY.md`, and `docs/adr/`.

> **Offline Independence Invariant:** Running lint, typecheck, tests, builds, and secret scans requires **zero** AI agents, **zero** Global Skills, **zero** Cloudflare credentials, and **zero** external network access.

## 1. Proportional Workflow Matrix (6 Task Types)

Select the lightest workflow justified by impact, complexity, and risk. All core steps rely strictly on skills active across all three supported agents.

| Task Type       | Scope / Risk Tier       | Recommended Flow (Core Cross-Agent Skills)                                                                       | Explicit Shortcuts Permitted                                                                 |
| --------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **New Project** | Greenfield product      | `grill-with-docs` → `domain-modeling` → `to-spec` → `to-tickets` → `tdd` + `implement` → `code-review` → Gate    | Skip `domain-modeling` only when no new domain terms or ADRs emerge                          |
| **New Feature** | Large / high-risk       | `grill-with-docs` → `to-spec` → `to-tickets` → `tdd` + `implement` → `code-review` → Gate                        | Combine spec & tickets for moderate single-PR features                                       |
| **New Feature** | Small / low-risk        | Focused `tdd` + implementation → optional `code-review` → Gate                                                   | **Explicitly skip grilling, formal spec, and ticket slicing**                                |
| **UI Redesign** | Single or multi-surface | `grill-with-docs` → optional `to-spec`/`to-tickets` → **PO Design Approval** → UI Tier → `code-review` → Gate    | Skip `to-spec`/`to-tickets` for single-surface redesigns; **never skip PO Design Approval**  |
| **Bug Fix**     | Localized or systemic   | `diagnosing-bugs` (repro, falsifiable hypotheses, root cause) → regression test (`tdd`) → minimal fix → Gate     | Skip `code-review` for small isolated fixes; run `code-review` for broad or high-risk fixes  |
| **Refactoring** | Architectural / wide    | `codebase-design` → optional expand-and-contract `to-tickets` → behavior-preserving tests → `code-review` → Gate | Use `codebase-design` when reshaping module seams or deepening interfaces                    |
| **Refactoring** | Minor / localized       | Behavior-preserving cleanup with existing tests green → Gate                                                     | **Explicitly skip `codebase-design`** for minor structural cleanups                          |
| **Maintenance** | Routine chores / docs   | Direct scoped execution → Gate                                                                                   | Skip grilling, specs, tickets, and UI tools unless introducing breaking/architectural change |

- **Gate:** Refers to the unified offline verification gate (`pnpm verify`) plus secret scans (`gitleaks dir . --redact=100`). Dependency installation (`pnpm install --frozen-lockfile`) remains strictly separated from offline verification.

## 2. Impact-Driven 3-Tier Frontend Design Overlay

Frontend design rigor is **decoupled from task type**. Choose **None / Tier 1 / Tier 2 / Tier 3** strictly by **UI impact, complexity, and risk** — never by task label alone (for example, a Worker-only **New Feature** uses **None**, while a visual **Bug Fix** may use **Tier 1**).

| UI Tier    | When to Select                                                               | Required Frontend Tools & Sequence                                                                                                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **None**   | Worker API (`src/worker/`), D1 migrations, scripts, docs, CI, hygiene, non-UI tasks | **Skip all frontend design skills completely.**                                                                                                                                                                                                  |
| **Tier 1** | Low-impact or localized UI tweak (copy, spacing, state fix, one control)     | `impeccable` (scoped polish/fix) → targeted real-browser verification with `playwright-cli`.                                                                                                                                                     |
| **Tier 2** | Moderate-impact UI (new screen, component flow, or multi-state surface)      | Read project `DESIGN.md` (when present) → **PO Design Approval** (mandatory for new UI surfaces) → **implement & craft** (`impeccable`) → static audit (`web-design-guidelines`) → desktop/mobile check (`playwright-cli`).                      |
| **Tier 3** | High-impact UI (greenfield visual direction or major multi-surface redesign) | `frontend-design` (creative direction) → `impeccable` (visual system & Open `DESIGN.md` Spec; `PRODUCT.md` optional) → **PO Design Approval** (mandatory) → **implement** → `web-design-guidelines` → full-flow desktop/mobile `playwright-cli`. |

### Local & Staging Browser Verification Boundaries

- **Offline Browser QA (Default):** Run host-level `playwright-cli` against the local dev server (`pnpm db:prepare:local`, then `pnpm dev`) using **100% synthetic seed data or mocked API responses**. Sign in with a local Test Session (`pnpm test-session create --env local`, [ADR-0015](adr/0015-operator-issued-test-sessions.md)). Never touch the Staging or Production D1 databases, never deploy, and never expose live PII or OAuth credentials during offline UI checks.
- **Live Staging Verification (Explicitly Authorized Only):** Only when verifying a live deployment with explicit user approval, use `playwright-cli` on Staging to verify the session cookie, JSON API responses (rather than HTML error pages), security headers, and RBAC / Service-Unit Scoping without capturing real citizen PII. Unit users see full names there, so take no screenshot, page snapshot or response body of a page that lists names ([ADR-0019](adr/0019-unit-users-read-names-of-their-own-unit.md)). `pnpm test-session create --env staging` (`STAFF` and `UNIT_ADMIN` only, always followed by `revoke`) needs no separate approval. A real Google OAuth 2.0 + PKCE login is checked by the user.

## 3. Cross-Cutting Guardrails

- **Mandatory PO Design Approval Gate:** Before implementing any **new UI surface** (Tier 2) or **major UI redesign / greenfield direction** (Tier 3), present the proposed visual direction, layout structure, and `DESIGN.md` changes to the Product Owner and obtain explicit approval first.
- **Global Design Hooks Are Advisory Only:** Host-level Global Design Hooks (such as Impeccable hooks / Impeccable Engine `0.1.35`) are self-correcting advisory aids — never a blocking quality gate and never a substitute for offline verification.
- **One Issue per Session & Upfront Full-Plan Ticketing:** Execute **one scoped GitHub Issue per agent session** (e.g., Governance Track sequence `T1 → T2 → T3 → T4`). When grilling produces a multi-phase plan, publish **all** phase tickets upfront in GitHub Issues (`--parent`, `--blocked-by`, and canonical triage labels from `docs/agents/triage-labels.md`) before implementing Phase 1 — never leave follow-up phases tracked only in chat context. Check open native blockers before claiming or starting work.
- **User-Invoked Skills (`disable-model-invocation: true`) Contract:** Several core Matt Pocock skills (`grill-with-docs`, `to-spec`, `to-tickets`, `implement`, `triage`, `retro`) declare `disable-model-invocation: true` in their upstream `SKILL.md` frontmatter. Agents that honor this flag (including Antigravity) exclude them from the model's `Available skills` list so they activate only when the user runs them explicitly as slash commands (e.g., `/grill-with-docs`, `/to-spec`, `/to-tickets`, `/implement`, `/triage`). When a user asks to proceed without typing those slash commands, the agent **must not skip those stages**: announce the gap per §5 (Graceful Degradation) and either pause for the user's slash command or execute the exact stage gates (Grill + ADR → Upfront GitHub Spec/Sub-issues → PO UI Approval → TDD → Implement → Code Review → Playwright → Verify Gate → PR).
- **Two-Layer Acceptance Verification:** Major governance or milestone acceptance follows two explicit layers:
  1. **Layer 1 — Network-Isolated Offline Verification Matrix** (dependency installation strictly separated from offline execution):
     - Standard offline verification pass
     - No-Global-Skills / isolated empty `HOME` and agent homes pass (proving zero runtime dependency on host Global Skills)
     - `.impeccable/` artifact resilience pass (temporary untracked `.impeccable/` artifacts ignored by Git with zero impact on verification, then cleanly removed)
     - Separate security & compliance checks: `gitleaks dir . --redact=100` and `gitleaks git . --redact=100` (0 leaks), PDPA synthetic-fixture verification, zero bundled local skills/hooks/MCP configs, and single-line `CLAUDE.md`.
  2. **Layer 2 — Live Read-Only 3-Agent Discovery & Global Config Invariance:**
     - Record **BEFORE SHA-256** checksums across `~/.claude/*`, `~/.codex/*`, `~/.gemini/*`, and `~/.agents/*`.
     - Run live read-only discovery across **Claude Code**, **Codex CLI** (via real `codex exec`), and **Antigravity (`agy`)**.
     - Record **AFTER SHA-256** checksums and verify **100% identical** (zero mutations to host globals or repository working tree).
- **Cross-Agent Skill Compatibility:** Core workflows use **only** skills active across Claude Code, Codex CLI, and Antigravity:
  - **Core engineering skills (active on all 3 agents):** `grill-with-docs`, `grilling`, `domain-modeling`, `to-spec`, `to-tickets`, `triage`, `codebase-design`, `tdd`, `implement`, `diagnosing-bugs`, `code-review`, `pr`, `prototype`, `research`, `retro`, `wizard`, `writing-for-agents`, `setup-matt-pocock-skills`.
  - **Core frontend design 4-tool matrix (active on all 3 agents):** `impeccable`, `frontend-design`, `web-design-guidelines`, `playwright-cli`.
  - **Core developer utilities (active on all 3 agents):** `gh`, `find-docs`.
  - **Agent-optional skills (never assumed by core workflows):** `grill-me`, `improve-codebase-architecture`, `implement-spec`, `wayfinder`, `handoff`, `ask-matt`, `teach`, `to-questionnaire`, `wait-what`, `find-skills`. Use the cross-agent core equivalents (`grill-with-docs`, `codebase-design`, `implement`) in shared workflows.

## 4. Artifact Policy (`DESIGN.md`, `PRODUCT.md`, `.impeccable/`)

- **Project-level `DESIGN.md` (Open `DESIGN.md` Spec):** Document the As-Is design system strictly from the live frontend (scheduled in T2). Honor an existing `DESIGN.md` whenever present; never silently overwrite an incumbent design system or invent tokens without explicit PO confirmation.
- **As-Is `PRODUCT.md`:** Prefer existing repository documentation (`README.md`, `GLOSSARY.md`, `docs/adr/`, GitHub Issues) and extract `PRODUCT.md` strictly from verified live system behavior — **never fabricate product or design requirements by guessing**.
- **`.impeccable/` runtime artifacts:** Ignored by default via `.gitignore`. Never commit `.impeccable/` runtime files without explicit project-level approval.

## 5. Graceful Degradation Contract

When running on a machine where a referenced skill is missing, unavailable, or disabled on the active agent:

1. **State the gap honestly** before proceeding (name the unavailable or disabled skill clearly).
2. **Never claim or imply** that the missing skill was executed.
3. **Offer and follow the manual equivalent** matching the same engineering discipline (for example: structured clarifying questions instead of `grill-with-docs`, manual red-green-refactor instead of `tdd`, manual Standards + Spec review instead of `code-review`, or manual responsive/accessibility checks instead of `web-design-guidelines` / `playwright-cli`), while still passing all offline verification checks.

## 6. Optional Global Skills Bootstrap Guide (Manual, Opt-In)

This guide is **100% optional and manual**. Repository workflows never download binaries, install skills, or mutate host/remote configurations automatically. Install Global Skills only into your **host-level** global skills directory — never inside this repository.

### Verified Upstream Sources & Pinned Baseline

Aligned with the Fedora Workstation Handbook `v1.3.1` (`9GotStory/fedora-handbook@d23232d`) and `9GotStory/react-gas-starter-template@b7697c3`:

| Skill Pack / Tool         | Verified Upstream Source                      | Pinned Version / Commit                                | Scope                                                                                               |
| ------------------------- | --------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| **Matt Pocock Skills**    | `https://github.com/mattpocock/skills`        | `bbadaa631c37af594e5a05c9cefacd9956136b18`             | Core engineering & productivity skills (`grill-with-docs`, `tdd`, `implement`, `code-review`, etc.) |
| **Impeccable**            | `https://github.com/pbakaus/impeccable`       | `v4.13.1` (`2c8eadfe116fd49e53ac8bc7e0b90495758335e5`) | Primary frontend design execution, critique, polish, and `DESIGN.md` craft                          |
| **Frontend Design**       | `https://github.com/anthropics/skills`        | `c82f95bc9d46711013adb11f692bcd915f559ce0`             | Greenfield / Tier 3 creative direction (`skills/frontend-design/SKILL.md`)                          |
| **Web Design Guidelines** | `https://github.com/vercel-labs/agent-skills` | `5a37a6329fbad3666c3207392a6a7c0110e92efb`             | Static web interface & accessibility audit (`skills/web-design-guidelines/SKILL.md`)                |
| **Playwright CLI**        | `@playwright/cli` (npm)                       | `0.1.25`                                               | External real-browser DOM, layout, and flow verification                                            |
| **GitHub CLI Skill**      | `https://github.com/cli/cli`                  | `529111a21612ff1e29dc45e567a157df24e0e243`             | Structured `gh` CLI patterns (`skills/gh/SKILL.md`)                                                 |

### Manual Opt-In Steps (Host Level Only)

1. Install desired global skills into your host-level global agent skills directory (linked into `~/.claude`, `~/.codex`, `~/.gemini` per host policy) pinned to the verified commits/versions above.
2. Install `@playwright/cli@0.1.25` globally if you run Tier 1–3 interactive browser checks.
3. Keep this repository free of bundled local skill directories (`.agents/`, `.claude/skills/`), `skills-lock.json`, `.mcp.json`, and project hooks — agents discover Project Rules from [AGENTS.md](../AGENTS.md) (and [CLAUDE.md](../CLAUDE.md) via `@AGENTS.md`) while resolving skills from the host Global Skills baseline.
