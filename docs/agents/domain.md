# Domain Docs

How engineering skills consume this repository's domain documentation when exploring the codebase. `9GotStory/3doctor-dashboard` uses a **single-context** layout with root `GLOSSARY.md` and root `docs/adr/`.

## Before Exploring, Read These

- **`GLOSSARY.md`** at the repo root (canonical domain terms: e.g., roles, Service-Unit Scoping, modules, D1 tables, PDPA masking).
- **`docs/adr/`**: read Architecture Decision Records touching the area you are about to modify.

If `GLOSSARY.md` or `docs/adr/` do not exist yet, **proceed silently**. Do not flag their absence or invent unverified domain terms upfront. They are established in Governance Track T2 (`#4`) and updated lazily via `/domain-modeling` when new terms or architectural decisions are resolved.

## File Structure

Single-context layout:

```text
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0000-template.md
│   └── ...
├── migrations/        # Cloudflare D1 schema
└── src/
    ├── client/        # React + Vite + Tailwind v4 SPA
    ├── worker/        # Hono JSON API on Cloudflare Workers
    └── shared/        # Schemas, RBAC, PDPA masking and parsers used by both
```

## Use the Glossary's Vocabulary

When your output names a domain concept (in an issue title, refactor proposal, hypothesis, or test name), use the exact term defined in `GLOSSARY.md` and avoid synonyms listed under `_Avoid_`.

If a concept you need is not in `GLOSSARY.md` yet, either you are inventing language the project does not use (reconsider) or there is a genuine domain gap (note it for `/domain-modeling`).

## Flag ADR Conflicts

If your proposal or implementation contradicts an existing ADR, surface the conflict explicitly rather than silently overriding it:

> _Contradicts ADR-000X (<short title>), but worth reopening because…_
