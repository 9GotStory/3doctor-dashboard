# Historical Archive

Archived pre-v5.x artifacts preserved for historical reference via `git mv`. Statements below reflect **only verifiable repository evidence** (current working tree, file headers, and source scans) — never treat archived plans as current architecture or unverified completion records.

## Archived Files

| File | Original Path | Verifiable Evidence |
| --- | --- | --- |
| [`legacy-index.html`](./legacy-index.html) | `index.html` | Legacy pre-v5.x Apps Script HTML dashboard. Source scan (`rg` across `src/`, `appsscript.json`, and `frontend/src/`) verified **zero runtime references** (`src/ClientApi.gs:3` contains only a legacy header comment; `src/Entry.gs` returns JSON API responses and inline OAuth redirect HTML via `HtmlService.createHtmlOutput(html)`). Excluded from GAS uploads via `.claspignore`. |
| [`SYSTEM_REVIEW.md`](./SYSTEM_REVIEW.md) | `docs/SYSTEM_REVIEW.md` | Point-in-time automated review header dated `2026-07-15` scoping legacy v4.0.0 files (`code.gs`, `index.html`, `sync.html`). `code.gs` and `sync.html` are not present in the current working tree; `src/` currently contains 13 `.gs` files and `frontend/` contains the React/Vite SPA. |
| [`BUG_ALL_FIX_PLAN.md`](./BUG_ALL_FIX_PLAN.md) | `docs/BUG_ALL_FIX_PLAN.md` | Historical v4.x bug-fix plan header dated `2026-07-15` targeting `code.gs` (`runFetch()` `ALL` dead code). Document header states `Status: 🟠 Code deployed — รอ manual test (T1–T7)`. Current `src/Config.gs` defines `MODULE_REGISTRY` and `MODULE_GROUPS.ALL` (`["NCDS", "CARB", "ELDERLY_WAIT", "ELDERLY_OK"]`); manual test `T1–T7` execution evidence is not recorded here. |
| [`PHASE_1_PLAN.md`](./PHASE_1_PLAN.md) | `docs/PHASE_1_PLAN.md` | Historical v4.x plan header dated `2026-07-16` for migrating `Logger.log` calls in `code.gs` to `console.*`. Document header states `Status: 🟡 Planning`. Source scan (`rg -c "Logger\.log" src/`) currently reports `0` matches across `src/*.gs`; Cloud Error Reporting manual checks listed in the plan are not verified in this archive. |
| [`REFACTOR_PLAN.md`](./REFACTOR_PLAN.md) | `docs/REFACTOR_PLAN.md` | Historical 5-phase refactor plan header dated `2026-07-16` targeting `code.gs` modularization. Document header states `Status: 🟡 Planning`. Current working tree has no root `code.gs` and contains 13 `.gs` files under `src/`; individual checklist items in the plan are not independently re-verified here. |
