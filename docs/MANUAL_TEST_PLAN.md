# 🧪 Manual + Automated Test Plan — 3Doctor Dashboard

> **Last updated:** 2026-12-14 (Synced with Offline Verification Gate, Tambon Scoping & PDPA Masking)
> **Production:** @133 (v5.3.6) | **Frontend URL:** `https://3doctor-dashboard.pages.dev`

---

## 📋 Test Categories

| Category | When | How |
|---|---|---|
| **Offline Verification Gate** | Every PR / pre-deploy / local check | `npm run verify` + `gitleaks dir . --redact=100` |
| **GAS `runAllTests` (pure)** | Pre-deploy (via offline VM) + daily 07:00 Bangkok | `npm run verify:gas` / Apps Script Editor → Run > `runAllTests` |
| **Integration tests (live)** | Manual — before major backend deploy | Apps Script Editor → Run > `testXyz` |
| **Manual UI tests (A/B/C/D)** | After changes that touch user-facing code | Offline synthetic `playwright-cli` (default) or live browser (`https://3doctor-dashboard.pages.dev`) |
| **Error Reporting check** | After catch block changes | Force error → check Stackdriver |

---

## 🤖 Offline Verification Gate & Automated Tests

### Unified Offline Verification Gate (`npm run verify`)

รันแบบ **100% offline** (แยกขั้น `npm --prefix frontend ci` ออกจาก `npm run verify`, ไม่ใช้ GAS credentials หรือ live Sheet):

```bash
# 1. Dependency installation (online, once or when lockfile changes)
npm --prefix frontend ci

# 2. Unified offline verification gate
npm run verify

# 3. Separate secret scans (must report 0 leaks)
gitleaks dir . --redact=100
gitleaks git . --redact=100
```

| Script | What it verifies |
|---|---|
| `npm run verify:governance` | Governance hygiene (`CLAUDE.md === @AGENTS.md`, zero bundled skills/hooks/MCP, untracked `.clasp.json`, `.impeccable/` ignore, `.nvmrc=26`, quality-only CI) + separate PDPA / synthetic fixture / artifact audit (`npm run verify:pdpa`) |
| `npm run verify:claspignore` | Offline `.claspignore` manifest check confirming strictly 14 files (`appsscript.json` + 13 `src/*.gs`, zero remote calls) |
| `npm run verify:gas` | Static UTF-8/BOM/Mojibake/syntax check + Node VM 4-seam harness (Seam A pure logic + `runAllTests()`, Seam B PKCE RFC 4648/7636 vectors, Seam C AuthZ/RBAC/Tambon/PDPA fakes, Seam D fail-fast throwing stubs for `UrlFetchApp`/`DriveApp`/`ScriptApp`) |
| `npm run verify:deploy-guards` | Positive & negative mock-command tests for fail-closed `deploy.sh` / `deploy.ps1` guards |
| `npm run verify:frontend` | `oxlint`, `tsc -b --noEmit`, `vitest run`, and offline `vite build` (`VITE_API_URL=https://offline.invalid/exec`) |

### GAS Pure Function Tests (17 — in `src/Tests.gs` `runAllTests`)

| Test | Function tested | What it verifies |
|---|---|---|
| `testResolveModules` | `resolveModules` | `MODULE_GROUPS` + `MODULE_REGISTRY` consistency |
| `testDeepFreeze` | `deepFreeze` (via `CONFIG`/`MODULE_REGISTRY`/`MODULE_GROUPS`) | 4 mutation attempts throw `TypeError` |
| `testMaskPII` | `maskPII` | 13-digit ID + JSON fields + mobile + `+66` + dashed ID + escaped quotes |
| `testMaskName` | `maskName` | Adaptive length-based PDPA name masking per word |
| `testFormatBirthYear` | `formatBirthYear` | CE/BE conversion + ISO/`dd-mm-yyyy`/`dd/mm/yyyy` + edge cases |
| `testExtractCookies` | `extractCookies` | Multi/single/lowercase/none `Set-Cookie` parsing |
| `testBuildCookieHeader` | `buildCookieHeader` | Cookie obj → `"k=v; k=v"` serialization |
| `testValidateModuleRegistry` | `validateModuleRegistry` | Required fields exist on all 4 modules |
| `testLogEntry` | `logEntry` | `HH:MM:SS` timestamp format |
| `testAggregateScreened` | `aggregateScreened` | Tambon + 9-dimension aggregation |
| `testNormalizeEmail` | `normalizeEmail` | Case/whitespace + Gmail `+tag` / `googlemail.com` normalization (preserves dots) |
| `testHasRole` | `hasRole` | `SUPER_ADMIN` > `UNIT_ADMIN` > `STAFF` rank comparisons |
| `testFilterByTambon` | `filterByTambon` | Filters rows by native `ตำบล` column; empty scope returns all (`SUPER_ADMIN`); sentinel returns 0 rows |
| `testComputeUserScope` | `computeUserScope` | `SUPER_ADMIN` → `[]`; `UNIT_ADMIN`/`STAFF` → split `user.tambon`; missing/null → fail-closed `['__NO_TAMBON__']` |
| `testBase64UrlEncodeBytes` | `base64UrlEncodeBytes` | RFC 4648 §5 base64url encoding without padding |
| `testGenerateCodeVerifier` | `generateCodeVerifier` | RFC 7636 §4.1 43-char base64url verifier |
| `testComputeCodeChallenge` | `computeCodeChallenge` | RFC 7636 S256 challenge digest |

**Run:**
- Offline (recommended): `npm run verify:gas`
- Manual (live GAS): Apps Script Editor → Run > `runAllTests`
- Auto: Daily 07:00 Bangkok (via `setupTestTrigger`)
- Pre-deploy: `deploy.ps1` / `deploy.sh` → runs `npm run verify` fail-closed (aborts immediately on failure; no bypass prompt)

**Expected summary:**
```
{ step: 'runAllTests summary', passed: 17, failed: 0, total: 17 }
```

**Failure → Stackdriver Error Reporting auto-notifies** (via §3.2 `console.error(e)` pattern)

### Integration tests (4 — manual only, excluded from offline harness)

| Test | Function tested | When to run |
|---|---|---|
| `testLogin` | `doLogin` | After `Auth.gs` changes / network issues |
| `testApi` | `getNcdsJson` + `getCarbJson` | After `ClientApi.gs` changes |
| `testGetElderlyJson` | `getElderlyJson` (cache + `aggregateScreened`) | After elderly data structure changes |
| `testGetElderlyScreened` | `getElderlyScreened` (pagination + cache) | After pagination logic changes |

---

## 👤 Manual UI Tests

### A — Dashboard (`https://3doctor-dashboard.pages.dev/`)

| ID | Test | Steps | Expected |
|---|---|---|---|
| A1 | Dashboard loads | 1. Open `https://3doctor-dashboard.pages.dev/` and login via Google OAuth + PKCE | Header + KPI cards render |
| A2 | `5 บทบาท NCDs` tab | 1. Wait for load | Total + lastUpdated + 6 KPI cards + charts show real numbers |
| A3 | CARB tab | 1. Switch to `นับคาร์บ` tab | Total + lastUpdated + 2 KPI cards + charts show real numbers |
| A4 | Elderly wait table | 1. Switch to `คัดกรองผู้สูงอายุ` → `รอคัดกรอง` | Records load (paginated) |
| A5 | Elderly screened table | 1. Click `คัดกรองแล้ว` tab | Records load (server-paginated 50/page) |
| A6 | Filter by tambon | 1. Select tambon(s) in global `TambonMultiSelect` | KPIs, charts, and tables filter within permitted scope |

### B — Sync Console (`https://3doctor-dashboard.pages.dev/sync`, `SUPER_ADMIN` only)

| ID | Test | Steps | Expected |
|---|---|---|---|
| B1 | AuthZ guard | 1. Login as `SUPER_ADMIN` and open `/sync`; verify `UNIT_ADMIN`/`STAFF` cannot access `/sync` or call `runFetch` | `SUPER_ADMIN` sees Sync Console; non-admin denied (`unauthorized`) |
| B6 | Sync All | 1. Click "Sync All" 2. Wait 2-3 min | All 4 modules success (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`) |
| B7 | Cache invalidate | 1. After B6, refresh `https://3doctor-dashboard.pages.dev/` | New data shows immediately (`CACHE_VER` bumped) |
| B-RETRY | Retry trigger | 1. Force fail (e.g. upstream error) 2. Sync All | Auto-retry scheduled (`retryFetch`, 10-min delay, max 5) |

### C — Edge cases

| ID | Test | Steps | Expected |
|---|---|---|---|
| C1 | Empty sheet | 1. Test empty sheet state 2. Reload dashboard | Graceful "no data" message (not crash) |

### D — Mobile Responsive (iPhone SE 375px / iPad 768px)

Verify responsive layout after touching any frontend file in `frontend/src/`. By default, use host-level `playwright-cli` against local `frontend/` dev/preview with **100% synthetic mocked API responses** (live GAS + Cloudflare verification only with explicit authorization per [docs/agent-workflow.md](agent-workflow.md)).

| ID | Test | Steps | Expected |
|---|---|---|---|
| D1 | Dashboard tabs fit | 1. Resize to 375×667 2. Open `/` | 3 tabs (`5 บทบาท NCDs` / `นับคาร์บ` / `คัดกรองผู้สูงอายุ`) fit horizontally; no page horizontal scroll |
| D2 | Wide table → card list | 1. Mobile viewport 2. NCDs tab | Card list renders (not table); each card shows name + tambon + status chips wrapping |
| D3 | Narrow table sticky col | 1. Mobile viewport 2. Elderly → รอคัดกรอง tab | Table scrolls horizontally; "ชื่อ-นามสกุล" column sticky on left |
| D4 | Charts fit | 1. Mobile viewport 2. Each tab | No axis label cropping; chart height ≤ 240px on mobile |
| D5 | Filter bar grid | 1. Mobile viewport 2. Any filterable table | Search spans full width; tambon/status selects 2-col grid; touch targets ≥ 40px |
| D6 | Excel export buttons icon-only | 1. Mobile viewport | Export Excel (`.xlsx`) button shows only icon (text hidden via `hidden sm:inline`) |
| D7 | Desktop regression | 1. Resize to 1280×800 | All tables render as tables (no card list); 6-col KPI grid; charts at full height |
| D8 | Sync Console mobile | 1. `/sync` at 375px | 2×2 module grid; log panel horizontally scrollable |
| D9 | Login mobile | 1. `/login` at 375px | "ลงชื่อเข้าใช้ด้วย Google" button fits, no horizontal scroll |

**Verified 2026-07-28:** D1–D7 pass via Playwright (mock data). D8/D9 unverified but pattern is identical.

---

## ⚙️ Setup Procedures (one-time)

### Initial setup (after deploy)

1. **Set credentials:**
   ```
   Apps Script Editor → Run > setCredentials
   → ใส่ PID + Password → Save
   ```

2. **Install auto-fetch trigger:**
   ```
   Apps Script Editor → Run > setupTrigger
   → fetchAll every 6 hours
   ```

3. **Install auto-test trigger (recommended):**
   ```
   Apps Script Editor → Run > setupTestTrigger
   → runAllTests daily at 07:00 Bangkok
   ```

### Verify setup

```
Apps Script Editor → Triggers (clock icon)
Expected triggers:
- fetchAll: every 6 hours
- runAllTests: every day at 07:00
```

---

## 🚨 Error Scenarios Test

### Verify Error Reporting works (Phase 1 + §3.2)

1. Apps Script Editor → set wrong credentials temporarily
2. Run `fetchAll` → should fail with "Login failed"
3. Check [Cloud Error Reporting console](https://console.cloud.google.com/errors)
4. **Expected:** New error appears within 1-2 minutes with stack trace
5. Restore correct credentials

### Verify maskPII works (Phase 3 §3.4)

1. Apps Script Editor → Run > `testMaskPII`
2. Check log output — should show all PII redacted
3. Expected output: `✅ All PII patterns redacted (including edge cases)`

### Verify deepFreeze works (Phase 3 §3.3)

1. Apps Script Editor → Run > `testDeepFreeze`
2. Check log — should show 4/4 TypeError thrown
3. Expected output: `Result: 4 pass / 0 fail`

---

## 📊 Test Frequency

| Test | Frequency | Owner |
|---|---|---|
| `npm run verify` + `gitleaks` | Every PR / commit / pre-deploy | Developer & CI (`.github/workflows/ci.yml`) |
| `runAllTests` (auto) | Daily 07:00 Bangkok | Auto-trigger |
| Integration tests | After major backend refactor | Developer (manual) |
| A/B/C/D UI tests | After user-facing changes | QA / developer |
| Error Reporting check | After catch block changes | Developer |

---

## 🎯 Access Scoping & PDPA Verification — `USERS.tambon` Scoping & Server-Side Masking

> **Goal:** Confirm `UNIT_ADMIN` / `STAFF` see ONLY records matching their assigned `USERS.tambon` with server-side PDPA name masking (`maskName`), missing `tambon` fails closed (`['__NO_TAMBON__']`), and `SUPER_ADMIN` sees district-wide unmasked data.

### Automated offline coverage (`npm run verify:gas`)

| Test / Seam | Function(s) tested | What it verifies |
|---|---|---|
| `testFilterByTambon` | `filterByTambon` (`UserAuth.gs`) | `SUPER_ADMIN` (`[]`) sees all rows; `UNIT_ADMIN`/`STAFF` see only rows matching native `ตำบล` column; `['__NO_TAMBON__']` returns 0 rows |
| `testComputeUserScope` | `computeUserScope` (`UserAuth.gs`) | `SUPER_ADMIN` → `[]`; comma-separated `user.tambon` → trimmed list; null/empty non-admin → fail-closed `['__NO_TAMBON__']` |
| `testMaskName` | `maskName` (`Utils.gs`) | Length-adaptive masking per whitespace-separated word |
| Seam C (`tests/gas/seam-c-authz-scoping-pdpa.test.mjs`) | `Entry.gs`, `UserAuth.gs`, `ClientApi.gs`, `SyncApi.gs` | End-to-end offline AuthZ, Tambon scoping, server-side PDPA masking (`ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, `อสม.รับผิดชอบ`), role-isolated cache keys (`CACHE_VER` + `scopeHash` + `user.role`), and `SUPER_ADMIN`-only Sync Console using 100% synthetic fixtures |

**Total:** 17 pure tests in `runAllTests` + offline GAS 4-seam suite (`tests/gas/`).

### Manual verification — end-to-end tambon scoping & PDPA (live authorized only)

**Prerequisites:**
- `USERS` sheet has at least one row with `role=UNIT_ADMIN` and explicit `tambon` (e.g., synthetic example `unit-head@example.com`, `tambon=ป่าแดด`, `active=true`)
- `USERS` sheet has a `SUPER_ADMIN` account (e.g., `admin@example.com`)
- `NCDS_DATA` / `CARB_DATA` / `ELDERLY_WAIT` / `ELDERLY_OK` contain the native `ตำบล` column from 3doctor exports

**Steps:**

1. **Login as `SUPER_ADMIN`** at `https://3doctor-dashboard.pages.dev`
   - Header shows `Admin` badge (no `PDPA` badge) and Sync Console button
   - Open each tab (`5 บทบาท NCDs`, `นับคาร์บ`, `คัดกรองผู้สูงอายุ`)
   - Confirm full unmasked names and district-wide row counts across all subdistricts

2. **Logout, login as `UNIT_ADMIN`** (scoped to `tambon=ป่าแดด`)
   - Header shows `หัวหน้า` badge **and** `PDPA` badge; Sync Console button does NOT appear
   - Global `TambonMultiSelect` and all tabs display **only** rows where `ตำบล === 'ป่าแดด'`
   - Personal name columns (`ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, `อสม.รับผิดชอบ`) arrive **masked from the server** (verify in browser DevTools Network response JSON)
   - `AUDIT_LOG` records `LOGIN_SUCCESS` with `scope=ป่าแดด`

3. **Verify fail-closed behavior for missing `tambon`:**
   - A `UNIT_ADMIN` / `STAFF` row with blank `tambon` receives sentinel `['__NO_TAMBON__']` → 0 rows across all endpoints (zero district-wide data leak)

4. **Test cache invalidation & role isolation:**
   - Confirm `UNIT_ADMIN` never receives cached unmasked `SUPER_ADMIN` responses (cache keys include `CACHE_VER`, `scopeHash`, and `user.role`)
   - After `SUPER_ADMIN` runs `fetchAll()` from `/sync`, `UNIT_ADMIN`'s next refresh reflects updated data (`invalidateElderlyCache` bumps `CACHE_VER`)

### Common failure modes

| Symptom | Likely cause | Fix |
|---|---|---|
| `UNIT_ADMIN` / `STAFF` sees 0 rows | `USERS.tambon` blank (fail-closed `['__NO_TAMBON__']`) or spelling mismatch against native `ตำบล` column | Populate/fix `USERS.tambon` and re-login to refresh session |
| `UNIT_ADMIN` sees all rows or unmasked names | `filterByTambon` / `maskName` bypassed or `user.role` missing from cache key | Run `npm run verify:gas` and inspect `ClientApi.gs` + `UserAuth.gs` |
| `AUDIT_LOG` missing `scope` value | Outdated `appendAudit` deployment | Verify `src/Sheet.gs` and `src/UserAuth.gs` deployment |
| Dashboard shows `unauthorized` | Session token expired (1-hr TTL) or role too low (`SUPER_ADMIN` required for `/sync`) | Re-login; verify `requireAuth(sessionToken, minRole)` |

---

## 📚 Related docs

- [README.md](../README.md) — project structure, offline verification gate + fail-closed deploy workflow
- [AGENTS.md](../AGENTS.md) & [docs/agent-workflow.md](agent-workflow.md) — governance guardrails, UI tiers, and browser verification boundaries
- [PRODUCT.md](../PRODUCT.md) — As-Is Product Truth
- [DESIGN.md](../DESIGN.md) — As-Is Design System Snapshot
- [GLOSSARY.md](../GLOSSARY.md) — canonical domain vocabulary & 8-sheet mapping
- [docs/USER_GUIDE.md](USER_GUIDE.md) & [docs/ADMIN_GUIDE.md](ADMIN_GUIDE.md) — operational guides
- [docs/adr/0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md](adr/0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md) — OAuth, RBAC, Tambon scoping & PDPA ADR
- [docs/adr/0003-offline-verification-gate-and-gas-testing-seams.md](adr/0003-offline-verification-gate-and-gas-testing-seams.md) — Offline Verification Gate & GAS 4-seam ADR
- [docs/adr/0005-governance-isolation-and-deployment-guards.md](adr/0005-governance-isolation-and-deployment-guards.md) — Governance Isolation & Fail-Closed Deploy Guards ADR
- [docs/archive/README.md](archive/README.md) — historical v4.x plans & legacy HTML index
- [src/Tests.gs](../src/Tests.gs) — GAS pure + manual integration test source code

---

## 📝 Change Log

| Date | Change |
|---|---|
| 2026-12-14 | Synced with Offline Verification Gate (`npm run verify`), 17 pure tests in `src/Tests.gs`, confirmed Cloudflare Pages URL (`https://3doctor-dashboard.pages.dev`), `USERS.tambon` scoping + PDPA verification, and Governance/Domain/ADR SSOT links |
| 2026-07-27 | Added Phase 5 verification (per-unit scoping) + 2 new pure tests (`testPadToFiveDigits`, `testGetUnitSource`) |
| 2026-07-19 | Initial creation — Phase 4 complete (9 pure tests + auto-trigger) |
