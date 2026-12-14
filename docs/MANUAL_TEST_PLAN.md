# 🧪 Manual + Automated Test Plan — 3Doctor Dashboard

> **Last updated:** 2026-07-27 (post-Phase 5 — per-unit data scoping)
> **Production:** @133 (v5.3.6)

---

## 📋 Test Categories

| Category | When | How |
|---|---|---|
| **Automated pure tests** | Pre-deploy + daily 07:00 Bangkok | `runAllTests` (Apps Script Editor → Run) |
| **Integration tests** | Manual — before major deploy | Apps Script Editor → Run > testXyz |
| **Manual UI tests (A/B/C)** | After deploys that touch user-facing code | Browser (`/exec` URL) |
| **Error Reporting check** | After catch block changes | Force error → check Stackdriver |

---

## 🤖 Automated Tests (Phase 4)

### Pure function tests (9 — in `runAllTests`)

| Test | Function tested | What it verifies |
|---|---|---|
| `testResolveModules` | resolveModules | MODULE_GROUPS + REGISTRY consistency |
| `testDeepFreeze` | deepFreeze (via CONFIG/REGISTRY/GROUPS) | 4 mutation attempts throw TypeError |
| `testMaskPII` | maskPII | 13-digit ID + JSON fields + mobile + +66 + dashed ID + escaped quotes |
| `testFormatBirthYear` | formatBirthYear | CE/BE conversion + ISO/dd-mm-yyyy/dd/mm/yyyy + edge cases |
| `testExtractCookies` | extractCookies | Multi/single/lowercase/none Set-Cookie parsing |
| `testBuildCookieHeader` | buildCookieHeader | Cookie obj → "k=v; k=v" serialization |
| `testValidateModuleRegistry` | validateModuleRegistry | Required fields exist on all 4 modules |
| `testLogEntry` | logEntry | HH:MM:SS timestamp format |
| `testAggregateScreened` | aggregateScreened | Tambon + dim aggregation (3 test cases) |

**Run:**
- Manual: Apps Script Editor → Run > `runAllTests`
- Auto: Daily 07:00 Bangkok (via `setupTestTrigger`)
- Pre-deploy: `deploy.ps1` / `deploy.sh` → `clasp run runAllTests`

**Expected output:**
```
✅ testResolveModules
✅ testDeepFreeze
✅ testMaskPII
✅ testFormatBirthYear
✅ testExtractCookies
✅ testBuildCookieHeader
✅ testValidateModuleRegistry
✅ testLogEntry
✅ testAggregateScreened
{ step: 'runAllTests summary', passed: 9, failed: 0, total: 9 }
```

**Failure → Stackdriver Error Reporting auto-notifies** (via §3.2 `console.error(e)` pattern)

### Integration tests (4 — manual only)

| Test | Function tested | When to run |
|---|---|---|
| `testLogin` | doLogin | After Auth.gs changes / network issues |
| `testApi` | getNcdsJson + getCarbJson | After ClientApi.gs changes |
| `testGetElderlyJson` | getElderlyJson (cache + aggregateScreened) | After elderly data structure changes |
| `testGetElderlyScreened` | getElderlyScreened (pagination + cache) | After pagination logic changes |

---

## 👤 Manual UI Tests

### A — Dashboard (public `/exec`)

| ID | Test | Steps | Expected |
|---|---|---|---|
| A1 | Dashboard loads | 1. Open `/exec` (no params) | Header + cards render |
| A2 | NCDs card | 1. Wait for load | Total + lastUpdated show real numbers |
| A3 | CARB card | 1. Wait for load | Total + lastUpdated show real numbers |
| A4 | Elderly wait table | 1. Scroll to wait section | Records load (paginated) |
| A5 | Elderly screened table | 1. Click ผู้สูงอายุคัดกรองแล้ว tab | Records load (paginated 50/page) |
| A6 | Filter by tambon | 1. Select tambon 2. Apply filter | Table filters correctly |

### B — Sync Console (`?page=sync`)

| ID | Test | Steps | Expected |
|---|---|---|---|
| B1 | Login (PIN) | 1. Enter PIN `9999` 2. Submit | Welcome sequence (single — no duplicate) |
| B6 | Sync All | 1. Click "Sync All" 2. Wait 2-3 min | All 4 modules success (NCDS, CARB, ELDERLY_WAIT, ELDERLY_OK) |
| B7 | Cache invalidate | 1. After B6, refresh `/exec` dashboard | New data shows immediately |
| B-RETRY | Retry trigger | 1. Force fail (e.g. disconnect network briefly) 2. Sync All | Auto-retry scheduled → success on retry |

### C — Edge cases

| ID | Test | Steps | Expected |
|---|---|---|---|
| C1 | Empty sheet | 1. Delete a sheet 2. Reload dashboard | Graceful "no data" message (not crash) |

### D — Mobile Responsive (iPhone SE 375px / iPad 768px)

Verify responsive layout after touching any frontend file in `frontend/src/`. Use Playwright MCP with `browser_resize` or browser devtools device emulation.

| ID | Test | Steps | Expected |
|---|---|---|---|
| D1 | Dashboard tabs fit | 1. Resize to 375×667 2. Open `/` | 3 tabs (NCDs / คาร์บ / ผู้สูงอายุ) fit horizontally; no page horizontal scroll |
| D2 | Wide table → card list | 1. Mobile viewport 2. NCDs tab | Card list renders (not table); each card shows name + tambon + status chips wrapping |
| D3 | Narrow table sticky col | 1. Mobile viewport 2. Elderly → รอคัดกรอง tab | Table scrolls horizontally; "ชื่อ-นามสกุล" column sticky on left |
| D4 | Charts fit | 1. Mobile viewport 2. Each tab | No axis label cropping; chart height ≤ 240px on mobile |
| D5 | Filter bar grid | 1. Mobile viewport 2. Any filterable table | Search spans full width; tambon/status selects 2-col grid; touch targets ≥ 40px |
| D6 | CSV buttons icon-only | 1. Mobile viewport | Export CSV button shows only icon (text hidden via `hidden sm:inline`) |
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
| `runAllTests` (auto) | Daily 07:00 Bangkok | Auto-trigger |
| `runAllTests` (pre-deploy) | Before each production deploy | Developer (via deploy.sh) |
| Integration tests | After major refactor | Developer (manual) |
| A/B/C UI tests | After user-facing changes | QA / developer |
| Error Reporting check | After catch block changes | Developer |

---

## 🎯 Phase 5 Verification — Per-Unit Data Scoping

> **Goal:** Confirm UNIT_ADMIN / STAFF see ONLY their unit's data, and SUPER_ADMIN sees everything.

### Automated coverage (added 2026-07-27)

| Test | Function tested | What it verifies |
|---|---|---|
| `testPadToFiveDigits` | `padToFiveDigits` (Utils.gs) | Zero-pads `6413` → `"06413"`, leaves `"UNKNOWN"` / Thai names unchanged |
| `testGetUnitSource` | `getUnitSource` (Config.gs) | Returns `{type:'column', column:'สังกัดหน่วยบริการ'}` for NCDS/CARB, `{type:'map', column:'...'}` for ELDERLY modules, `null` for unknown |
| `testFilterByUnits` (existing) | `filterByUnits` | SUPER_ADMIN sees all rows; UNIT_ADMIN/STAFF see only their unit_code |
| `testComputeUserScope` (existing) | `computeUserScope` | Resolves user role + assigned unit → list of visible unit codes |

**Total:** 19 pure tests in `runAllTests` (was 17 before Phase 5).

### Manual verification — end-to-end scoping

**Prerequisites:**
- USERS sheet has at least one row with `role=UNIT_ADMIN` (e.g. `songdho@gmail.com`, `unit_code=06413`)
- UNITS sheet has the matching `code=06413` row marked active
- NCDS_DATA / CARB_DATA / ELDERLY_WAIT / ELDERLY_OK column A contains real `unit_code` values (not `LEGACY`)

**Steps:**

1. **Login as SUPER_ADMIN** (your admin Gmail)
   - Open each dashboard (NCDs, ผู้สูงอายุ, CARB)
   - Note the total row counts / KPI numbers
   - Example baseline: NCDS_DATA ≈ 1572 rows, ELDERLY_OK ≈ 12009 rows

2. **Logout, login as UNIT_ADMIN** (e.g. `songdho@gmail.com`)
   - Header should show "หัวหน้า" badge (not "Admin")
   - Each dashboard should show **fewer** rows than SUPER_ADMIN
   - Sync Console button should NOT appear (UNIT_ADMIN cannot run fetch)
   - AUDIT_LOG gets a new `LOGIN_SUCCESS` row with `unit_code=06413`

3. **Verify column A in each data sheet** has correct padded codes:
   ```
   NCDS_DATA:   column A = "06413" (text, NOT 6413 number)
   CARB_DATA:   column A = "06413"
   ELDERLY_WAIT: column A = "06413"
   ELDERLY_OK:  column A = "06413"
   ```
   If any cell shows `6413` (no leading zero), run `fixUnitCodeFormat()` from Apps Script Editor to repair.

4. **Test cache invalidation:** While logged in as UNIT_ADMIN, ask SUPER_ADMIN to run `fetchAll()` from Sync Console. UNIT_ADMIN's next dashboard refresh should reflect the new data (cache version bump via `invalidateElderlyCache`).

### Common failure modes

| Symptom | Likely cause | Fix |
|---|---|---|
| UNIT_ADMIN sees 0 rows | unit_code mismatch (text "06413" vs number 6413) | Run `fixUnitCodeFormat()` |
| UNIT_ADMIN sees all rows (same as SUPER_ADMIN) | `filterByUnits` not called in endpoint OR scope hash mismatch | Check `ClientApi.gs` — endpoint must pass `visibleUnits` to `buildResponse` |
| AUDIT_LOG unit_code stripped to 6413 | `appendAudit` not deployed | Redeploy via `clasp deploy -i <deploymentId>` |
| Dashboard shows "unauthorized" | Session token expired or role too low for endpoint | Re-login; check `requireAuth(sessionToken, ROLES.STAFF)` call |

---

## 📚 Related docs

- `docs/archive/REFACTOR_PLAN.md` — historical v4.x refactor plan (§4.1-4.6)
- `README.md` — project structure + deploy workflow
- `src/Tests.gs` — test function source code

---

## 📝 Change Log

| Date | Change |
|---|---|
| 2026-07-27 | Added Phase 5 verification (per-unit scoping) + 2 new pure tests (`testPadToFiveDigits`, `testGetUnitSource`) |
| 2026-07-19 | Initial creation — Phase 4 complete (9 pure tests + auto-trigger) |
