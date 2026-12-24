## Summary

<!-- Briefly describe what changed and why. -->

-

## Linked Issue

<!-- Use `Closes #<number>` for standalone issues or `Part of #<number>` for sub-tickets. -->

Closes #

## Verification

- [ ] Unified offline verification gate passes (`pnpm verify` — governance + separate PDPA/synthetic data check, typecheck, lint, format check, client and Worker tests, build)
- [ ] Secret scan passes with 0 leaks (`gitleaks dir . --redact=100`)
- [ ] `/code-review` completed against repository standards (`AGENTS.md`) and the linked issue/spec

## Security, PDPA & Deployment Checklist

- [ ] No secrets, `.env`, `.env.local`, `.dev.vars`, Worker Secrets, OAuth secrets, browser-state files, or real citizen PII are committed
- [ ] No bundled local skills (`.agents/`, `.claude/skills/`, `skills-lock.json`), `.mcp.json`, project hooks, or `.impeccable/` artifacts are committed; `CLAUDE.md` remains single-line `@AGENTS.md`
- [ ] Backend / auth / data scoping changes (if any): Google OAuth 2.0 + PKCE, four-tier RBAC (`SUPER_ADMIN` / `ADMIN` / `UNIT_ADMIN` / `STAFF`), Service-Unit Scoping, and PDPA masking (`maskPII` / `maskName`) preserved
- [ ] Deployment: D1 migrations (if any) are listed and will be applied before the Worker is deployed; no deploy automation or production secrets in GitHub Actions; zero unapproved Staging or Production deployments
- [ ] UI changes (if any): `DESIGN.md` adhered to (when present), mandatory PO Design Approval obtained before new UI surfaces or major redesigns, and desktop/mobile responsive & accessibility checks verified
