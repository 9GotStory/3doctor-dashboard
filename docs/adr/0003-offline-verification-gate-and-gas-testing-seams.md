# ADR-0003: Offline Verification Gate and GAS 4-Seam Testing Strategy

- **Status:** Superseded by [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md) (GAS 4-Seam Node VM harness replaced by `@cloudflare/vitest-plugin` Miniflare + D1 in v6.0.0; Offline Independence & 100% Synthetic Fixtures invariants preserved)
- **Date:** 2026-12-14
- **Scope:** Testing, Quality Assurance, GAS Backend (`src/*.gs`), Frontend (`frontend/`)

---

## Context

Currently, frontend verification runs cleanly offline (`oxlint`, `tsc -b --noEmit`, `vitest run`, `vite build`), whereas Google Apps Script backend verification (`src/Tests.gs`) has three critical gaps:

1. **Live-cloud coupling:** `deploy.sh` and `deploy.ps1` invoke `clasp run runAllTests`, which requires an online API executable deployment and Google OAuth credentials — unavailable in offline workstations or quality-only CI.
2. **Broken `src/Tests.gs` state:** `src/Tests.gs` contains UTF-8 Mojibake in comments/assertions and references four removed legacy v5.3–v5.4 functions (`testInjectUnit`, `testFilterByUnits`, `testPadToFiveDigits`, `testGetUnitSource`) in `runAllTests()` and `coverageReport()`, while omitting `testMaskName` and `testFilterByTambon`.
3. **No local runtime harness for GAS global files:** Apps Script shares one flat global scope across all 13 `src/*.gs` files with Google runtime globals (`Utilities`, `CacheService`, `SpreadsheetApp`, `ContentService`, `PropertiesService`, `UrlFetchApp`, `DriveApp`, `ScriptApp`), without ES module `import`/`export` syntax.

At the same time, security and governance policies require **100% offline verification** with **zero GAS credentials**, **zero live Google Sheets access**, **zero real citizen PII**, and **zero edits to the 12 GAS application files** (only `src/Tests.gs` repair is permitted in T3 `#5`).

## Decision

Adopt a **staged Offline Verification Gate** and a **4-Seam GAS Testing Architecture** executed in a local Node.js `vm` harness (scheduled for implementation in Governance Track T3 `#5`, Parent Spec `#2`):

### 1. Staged Verification Rule (Active Now in T1–T2)
- **During T1–T2 (Current):** Enforce **only** existing offline checks:
  - Frontend lint, typecheck, and unit tests: `cd frontend && npm run lint && npx tsc -b --noEmit && npm run test`
  - Secret scan: `gitleaks dir . --redact=100` (must report 0 leaks)
  - Targeted checks: `cd frontend && npm run build` (when `frontend/` changes) and offline `clasp status --json` manifest check (when root/GAS files change).
  - Do **not** require root `npm run verify` until T3 (`#5`) creates it.
- **In T3 (`#5`):** Introduce root `package.json` with unified offline `npm run verify` (frontend lint + typecheck + tests + build, Node VM GAS seam tests, offline `.claspignore` manifest check, and repo hygiene checks), keeping **dependency installation** (`npm --prefix frontend ci`) strictly separated from **network-isolated verification**.

### 2. GAS 4-Seam Testing Architecture (Scheduled for T3 `#5`)
Load all 13 `src/*.gs` files into an isolated Node.js `vm` context (mirroring GAS V8 flat global hoisting without modifying the 12 application `.gs` files) and verify behavior across four explicit seams using **100% synthetic fixtures**:

| Seam | Scope & Target Functions | Test Double / Environment |
| --- | --- | --- |
| **Seam A — Pure Logic** | `deepFreeze`, `maskPII`, `maskName`, `validateModuleRegistry`, `resolveModules`, `extractCookies`, `buildCookieHeader`, `aggregateScreened`, `formatBirthYear`, `hashScope`, `normalizeEmail`, `hasRole`, `filterByTambon`, `computeUserScope`, `parseBool`, `logEntry` | Zero GAS service mocks (pure JS; `hashScope` uses thin `Utilities.computeDigest` MD5 mock) |
| **Seam B — Thin Crypto / PKCE Seam** | `base64UrlEncodeBytes`, `generateCodeVerifier`, `computeCodeChallenge` | Deterministic `node:crypto` mock of `Utilities` (`getUuid`, `computeDigest`, `base64Encode`) verified against RFC 4648 §5 & RFC 7636 Appendix B vectors |
| **Seam C — AuthZ, Session, Scoping & PDPA Seam** | `Entry.gs` dispatch (`doGet`/`doPost`/`handleApiRequest`), `UserAuth.gs` session/role/scope (`getMe`, `requireAuth`, `computeUserScope`), `ClientApi.gs` & `SyncApi.gs` response shapes, Tambon Scoping, server-side PDPA masking, and role-isolated cache keys | In-memory fakes for `CacheService`, `SpreadsheetApp`, `ContentService`, `PropertiesService` populated exclusively with **synthetic fixtures** |
| **Seam D — Excluded Live Services** | `UrlFetchApp`, `DriveApp`, `ScriptApp`, plus manual integration tests (`testLogin`, `testApi`, `testGetElderlyJson`, `testGetElderlyScreened`) | **Fail-fast throwing stubs** injected into the VM context to prove zero accidental outbound HTTP, Drive, or live trigger calls offline |

### 3. `src/Tests.gs` Repair Scope (Scheduled for T3 `#5`)
- Repair UTF-8 Mojibake and update the test registry in `src/Tests.gs` only: remove the 4 deleted legacy test references (`testInjectUnit`, `testFilterByUnits`, `testPadToFiveDigits`, `testGetUnitSource`) and register `testMaskName` and `testFilterByTambon`.
- Keep all other 12 `src/*.gs` production files untouched.

## Alternatives Considered

- **Option A — Convert `src/*.gs` to TypeScript + bundler (e.g., esbuild/rollup):** Rejected because it alters the live GAS deployment architecture and violates the preservation invariant (keep modular `src/*.gs` intact).
- **Option B — Run `clasp run runAllTests` in CI using service account secrets:** Rejected because CI must remain strictly offline/quality-only with zero production secrets and zero live Google Cloud/Sheets mutations.

## Consequences

### Positive
- Deterministic, sub-second offline verification of both frontend and GAS security/privacy invariants (PKCE, RBAC, Tambon Scoping, PDPA masking, role-isolated cache keys) with zero network access or credentials.
- Clear boundary between offline verification (Seams A–C) and manually authorized live integration checks (Seam D).

### Negative / Trade-offs
- Node VM mocks must remain faithful to GAS V8 behavior (e.g., `Utilities.computeDigest` signed byte arrays vs unsigned buffers, `CacheService` string storage, `SpreadsheetApp` 1-based ranges).
- Live integration behavior (actual `3doctor.hss.moph.go.th` login, Drive Excel conversion, real Google OAuth round-trip) remains verified via manual operational procedures ([docs/MANUAL_TEST_PLAN.md](../MANUAL_TEST_PLAN.md)).

### Invariants & Guardrails
- **Offline Independence Invariant:** Running offline verification requires zero AI agents, zero Global Skills, zero GAS credentials, and zero external network access.
- **100% Synthetic Fixtures:** Never copy real citizen names, PIDs, emails, or live Sheet rows into test fixtures.

## References

- [AGENTS.md](../../AGENTS.md), [docs/agent-workflow.md](../agent-workflow.md)
- [src/Tests.gs](../../src/Tests.gs), [src/UserAuth.gs](../../src/UserAuth.gs), [src/ClientApi.gs](../../src/ClientApi.gs), [src/Utils.gs](../../src/Utils.gs)
- Parent Spec `#2` (Section 3 — Testing Seams & Offline Verification Specification) and T3 `#5`
