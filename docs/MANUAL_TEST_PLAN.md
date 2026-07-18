# 🧪 Manual + Automated Test Plan — 3Doctor Dashboard

> **Last updated:** 2026-07-19 (post-Phase 4)
> **Production:** @v98 (v4.6.2)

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

## 📚 Related docs

- `docs/REFACTOR_PLAN.md` — Phase 4 detailed plan (§4.1-4.6)
- `README.md` — project structure + deploy workflow
- `src/Tests.gs` — test function source code

---

## 📝 Change Log

| Date | Change |
|---|---|
| 2026-07-19 | Initial creation — Phase 4 complete (9 pure tests + auto-trigger) |
