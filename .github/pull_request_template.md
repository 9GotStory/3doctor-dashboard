## Summary

<!-- Briefly describe what changed and why. -->

-

## Linked Issue

<!-- Use `Closes #<number>` for standalone issues or `Part of #<number>` for sub-tickets. -->

Closes #

## Verification

- [ ] Unified offline verification gate passes (`npm run verify` — governance + separate PDPA/synthetic data check, offline `.claspignore` 14-file manifest, GAS 4-seam VM tests, deploy guard mock tests, frontend lint/typecheck/tests/build)
- [ ] Secret scan passes with 0 leaks (`gitleaks dir . --redact=100`)
- [ ] `/code-review` completed against repository standards (`AGENTS.md`) and the linked issue/spec

## Security, PDPA & Deployment Checklist

- [ ] No secrets, `.env`, `.env.local`, `.clasp.json`, `.clasprc*`, `ScriptProperties` values, OAuth secrets, or real citizen PII are committed
- [ ] No bundled local skills (`.agents/`, `.claude/skills/`, `skills-lock.json`), `.mcp.json`, project hooks, or `.impeccable/` artifacts are committed; `CLAUDE.md` remains single-line `@AGENTS.md`
- [ ] Backend / auth / data scoping changes (if any): Google OAuth 2.0 + PKCE, RBAC (`SUPER_ADMIN` / `UNIT_ADMIN` / `STAFF`), Tambon scoping, and PDPA masking (`maskPII` / `maskName`) preserved
- [ ] Cloudflare Pages & GAS isolation: confirmed whether changes affect Cloudflare Pages Build Watch Paths before pushing/merging to `main`; zero unapproved production deployments
- [ ] UI changes (if any): `DESIGN.md` adhered to (when present), mandatory PO Design Approval obtained before new UI surfaces or major redesigns, and desktop/mobile responsive & accessibility checks verified
