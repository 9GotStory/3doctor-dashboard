# ADR-0004: Global-First Multi-Agent & Frontend Design Governance Baseline

- **Status:** Accepted (As-Is Baseline)
- **Date:** 2026-12-14
- **Scope:** Governance, Multi-Agent Workflow, Frontend Design Process

---

## Context

`9GotStory/3doctor-dashboard` is maintained across multiple AI coding agents (**Claude Code**, **Codex CLI**, and **Antigravity**) aligned with the workstation and starter baselines (`9GotStory/fedora-handbook@d23232d` `v1.3.1` and `9GotStory/react-gas-starter-template@b7697c3`).

Without a unified governance layout, repositories drift into duplicated instruction files (`AGENTS.md` vs `CLAUDE.md`), committed vendor skill directories (`.agents/`, `.claude/skills/`, `.mcp.json`), unapproved UI redesigns on live production dashboards, or ad-hoc local `.scratch/` trackers that diverge from GitHub Issues.

## Decision

Adopt the **Canonical Global-First Multi-Agent & Frontend Design Baseline**:

### 1. 3-Layer Governance Separation
1. **Layer 1 — Global Workstation Baseline (Host Level, Read-Only):** User-managed global configs, skills, and advisory hooks under `~/.claude/*`, `~/.codex/*`, `~/.gemini/*`, and `~/.agents/*`. Repository workflows never mutate host globals.
2. **Layer 2 — Project Rules SSOT:** Root [AGENTS.md](../../AGENTS.md) is the canonical single source of truth across all agents. Root [CLAUDE.md](../../CLAUDE.md) must remain strictly a single-line import (`@AGENTS.md`) — any instruction sync (including `setup-matt-pocock-skills`) edits **only** `AGENTS.md`.
3. **Layer 3 — Read-on-Demand Workflow & Domain/Design Docs:** [docs/agent-workflow.md](../agent-workflow.md), [docs/agents/](../agents/), [GLOSSARY.md](../../GLOSSARY.md), [PRODUCT.md](../../PRODUCT.md), [DESIGN.md](../../DESIGN.md), and [docs/adr/](./) loaded on demand rather than bloating always-on context.

### 2. Zero-Bundled Skills & Cross-Agent Core Compatibility
- Keep the repository strictly free of bundled local skill folders (`.agents/`, `.claude/skills/`), `skills-lock.json`, `.mcp.json`, and project-level hooks.
- Core workflows reference only cross-agent skills active on Claude Code, Codex CLI, and Antigravity, backed by an explicit **Graceful Degradation Contract** when a host lacks a skill (state the gap honestly, never fabricate execution, follow the manual equivalent).
- Provide a **100% optional, manual opt-in** host bootstrap guide in [docs/agent-workflow.md](../agent-workflow.md).

### 3. Proportional Engineering Flow & Decoupled 3-Tier UI Overlay
- Scale engineering rigor to actual scope/risk via the 6-task-type **Proportional Workflow Matrix** (allowing explicit shortcuts on small features, minor refactors, and routine maintenance).
- Decouple UI rigor from task type via the **Impact-Driven 3-Tier UI Overlay** (`None` for backend/docs/CI; `Tier 1` localized polish; `Tier 2` moderate surface; `Tier 3` major redesign).
- Enforce the **Mandatory PO Design Approval Gate** before creating any new UI surface (Tier 2) or major UI redesign (Tier 3), honoring the As-Is baseline in [DESIGN.md](../../DESIGN.md).
- Treat host-level **Global Design Hooks** (e.g., Impeccable hooks) as **advisory-only** — never a blocking gate or substitute for offline verification. Keep `.impeccable/` runtime artifacts ignored in both `.gitignore` and `.claspignore`.

### 4. GitHub Issues Sole SSOT & One Issue per Session
- **GitHub Issues (`9GotStory/3doctor-dashboard`) is the sole SSOT** via `gh` CLI with mandatory target-repository verification (`gh repo view --json nameWithOwner`), explicit `--repo 9GotStory/3doctor-dashboard`, native `--parent` sub-issues, and native `--blocked-by` dependencies ([docs/agents/issue-tracker.md](../agents/issue-tracker.md)). **No `.scratch/` fallback.**
- Execute **One Issue per Session** (checking open native blockers before starting).
- Validate major governance milestones via **Two-Layer Acceptance Verification** (Layer 1 network-isolated offline matrix including No-Global-Skills and `.impeccable/` resilience; Layer 2 read-only 3-agent discovery with BEFORE/AFTER SHA-256 host-config invariance).

## Alternatives Considered

- **Option A — Bundle local `.agents/` or `.claude/skills/` inside the repository:** Rejected because it duplicates upstream skill maintenance across repos, risks leaking non-GAS assets into `clasp` or Cloudflare builds, and diverges from the Global-First workstation policy.
- **Option B — Maintain separate full instructions in `AGENTS.md` and `CLAUDE.md`:** Rejected due to inevitable rule drift between Claude Code and other agents.
- **Option C — Allow local `.scratch/` issue fallback:** Rejected because split trackers break native GitHub blocking dependencies and single-source visibility.

## Consequences

### Positive
- Consistent behavior across Claude Code, Codex CLI, and Antigravity with zero repo bloat and zero host-config mutation.
- Clear protection against unrequested UI redesigns on a live government healthcare dashboard.
- Offline checks remain 100% independent of AI tooling and Global Skills.

### Negative / Trade-offs
- Contributors wishing to run interactive skills (`impeccable`, `playwright-cli`, Matt Pocock skills) must perform the optional manual host-level setup once per workstation.
- Requires disciplined adherence to target-repo verification (`--repo`) and staged verification rules during governance rollout.

### Invariants & Guardrails
- `CLAUDE.md` must remain exactly `@AGENTS.md`.
- Never commit `.agents/`, `.claude/skills/`, `skills-lock.json`, `.mcp.json`, or `.impeccable/` artifacts.
- Never mutate `~/.claude/*`, `~/.codex/*`, `~/.gemini/*`, or `~/.agents/*` from repository tasks.

## References

- [AGENTS.md](../../AGENTS.md), [CLAUDE.md](../../CLAUDE.md), [docs/agent-workflow.md](../agent-workflow.md)
- [docs/agents/issue-tracker.md](../agents/issue-tracker.md), [docs/agents/triage-labels.md](../agents/triage-labels.md), [docs/agents/domain.md](../agents/domain.md)
- [DESIGN.md](../../DESIGN.md), Parent Spec `#2`
