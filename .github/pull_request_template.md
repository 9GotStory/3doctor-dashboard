## Summary

<!-- Briefly describe what changed and why. -->

-

## Linked Issue

<!-- Use `Closes #<number>` for standalone issues or `Part of #<number>` for sub-tickets. -->

Closes #

## Verification

- [ ] Offline frontend checks pass (`cd frontend && npm run lint && npx tsc -b --noEmit && npm run test`)
- [ ] Secret scan passes with 0 leaks (`gitleaks dir . --redact=100`)
- [ ] If `.claspignore`, root files, or GAS files changed: offline upload manifest verified against `@google/clasp` (strictly `appsscript.json` + 13 `src/*.gs`, zero remote push)
- [ ] `/code-review` completed against repository standards (`AGENTS.md`) and the linked issue/spec

## Security, PDPA & Deployment Checklist

- [ ] No secrets, `.env`, `.env.local`, `.clasp.json`, `.clasprc*`, `ScriptProperties` values, OAuth secrets, or real citizen PII are committed
- [ ] No bundled local skills (`.agents/`, `.claude/skills/`, `skills-lock.json`), `.mcp.json`, project hooks, or `.impeccable/` artifacts are committed; `CLAUDE.md` remains single-line `@AGENTS.md`
- [ ] Backend / auth / data scoping changes (if any): Google OAuth 2.0 + PKCE, RBAC (`SUPER_ADMIN` / `UNIT_ADMIN` / `STAFF`), Tambon scoping, and PDPA masking (`maskPII` / `maskName`) preserved
- [ ] Cloudflare Pages & GAS isolation: confirmed whether changes affect Cloudflare Pages Build Watch Paths before pushing/merging to `main`; zero unapproved production deployments
- [ ] UI changes (if any): `DESIGN.md` adhered to (when present), mandatory PO Design Approval obtained before new UI surfaces or major redesigns, and desktop/mobile responsive & accessibility checks verified
