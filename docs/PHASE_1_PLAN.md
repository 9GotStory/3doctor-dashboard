# 🚦 Phase 1 Plan — Logger Migration

> **Created:** 2026-07-16
> **Status:** 🟡 Planning
> **Parent plan:** `docs/REFACTOR_PLAN.md` (Phase 1)
> **Target file:** `code.gs`
> **Strategy:** Batch — migrate ทุก group แล้ว deploy ครั้งเดียว
> **Prerequisite:** Phase 0 ✅ deployed (v4.1.0 = version 68)

---

## 📌 ภาพรวม

เปลี่ยน `Logger.log` ทั้ง **101 calls** → `console.log/error/warn` เพื่อ:
1. ✅ ใช้ **Stackdriver Logging** (Cloud Logging) → search/filter ได้
2. ✅ เชื่อม **Cloud Error Reporting** อัตโนมัติ (เมื่อ `console.error(Error object)`)
3. ✅ Logs เก็บนานขึ้น (Logger.log หายใน 7 วัน, Stackdriver 30+ วัน)

### ทำไมต้อง Batch?

- ลด version/deploy cycles: 5 deploys → 1 deploy
- ลด downtime risk: แก้ทีเดียวทั้งไฟล์ → test ครั้งเดียว
- ✅ เหมาะเพราะ Logger migration เป็น pure refactor — **ไม่มี logic change**

---

## 🎯 Goals

| # | เป้าหมาย | วัดผล |
|---|---|---|
| G1 | ไม่มี `Logger.log` ค้างใน `code.gs` | `grep -c "Logger\.log" code.gs` = 0 |
| G2 | ทุก catch block ใช้ `console.error(e)` ส่ง Error object | grep ไม่พบ `Logger.log(".*STACK)` |
| G3 | ทุก function ยังทำงานเหมือนเดิม | Manual test A1-A6 ผ่าน |
| G4 | Cloud Error Reporting ทำงาน (trigger โดย `console.error(Error)`) | จำลอง error → ดูใน Cloud Console |

---

## 📋 Mapping Rules (สรุป)

### ทั่วไป — ดู emoji prefix เพื่อเลือก level

| Emoji ใน message | Level ใหม่ | เหตุผล |
|---|---|---|
| `✅`, `🎉`, `▶`, `──`, `═`, `→` | `console.log` (INFO) | ขั้นตอนปกติ |
| `❌`, `🚨` | `console.error` (ERROR) | ความล้มเหลว |
| `⚠️`, `⛔`, `🗑️` | `console.warn` (WARNING) | ต้องระวัง |
| `⏳`, `🔄`, `⏰`, `🕐` | `console.log` (INFO) | status update |
| อื่น ๆ (debug, status code) | `console.log` (INFO) | default |

### Catch block — SPECIAL CASE

```javascript
// ❌ OLD — Error Reporting ไม่ทำงาน
} catch (e) {
  Logger.log("❌ error: " + e.message);
  Logger.log("STACK: " + e.stack);
}

// ✅ NEW — Error Reporting trigger อัตโนมัติ
} catch (e) {
  console.error(e);   // ← ส่ง Error object, ไม่ใช่ string
  // ถ้าต้องการ context:
  // console.error({module: "fetchAll", error: e.message, stack: e.stack});
}
```

**กฎเหล็ก:** Catch block → `console.error(e)` เสมอ ไม่ใช่ `e.message` หรือ string

---

## 🗂️ Group Breakdown (6 groups)

### Group 1.1 — Auth (`doLogin`, `extractCookies`, `buildCookieHeader`)

**Lines:** `code.gs:620-700`
**Calls:** ~15

| Line | Current | New |
|---|---|---|
| 622 | `Logger.log("→ GET หน้า login...")` | `console.log("→ GET หน้า login...")` |
| 632 | `Logger.log("❌ GET login page error: " + e.message)` (in catch) | `console.error(e)` + `console.error({module: "doLogin", step: "GET login page"})` |
| 637 | `Logger.log("❌ GET login page status: " + ...)` | `console.error("❌ GET login page status: " + ...)` |
| 646 | `Logger.log("❌ หา csrf_token ใน HTML ไม่เจอ")` | `console.error("❌ หา csrf_token ใน HTML ไม่เจอ")` |
| 647 | `Logger.log("   snippet: " + html.substring(0, 400))` | `console.log({snippet: html.substring(0, 400)})` (structured) |
| 651 | `Logger.log("   csrf_token: " + csrfToken)` | `console.log("   csrf_token: " + csrfToken)` |
| 655 | `Logger.log("   page cookies: " + ...)` | `console.log("   page cookies: " + ...)` |
| 658 | `Logger.log("→ POST checkLogin...")` | `console.log("→ POST checkLogin...")` |
| 680 | (catch) | `console.error(e)` + structured |
| 684 | `Logger.log("   checkLogin status: " + ...)` | `console.log("   checkLogin status: " + ...)` |
| 685 | `Logger.log("   checkLogin body: "   + ...)` | `console.log({checkLoginBody: loginRes.getContentText().substring(0, 200)})` |
| 690 | `Logger.log("   all cookies: " + ...)` | `console.log("   all cookies: " + ...)` |
| 693 | `Logger.log("❌ ไม่พบ ci_session — login ไม่สำเร็จ")` | `console.error("❌ ไม่พบ ci_session — login ไม่สำเร็จ")` |

**Verification:**
- Run `testLogin` → Logger ใช้ console API
- Trigger error (wrong password ชั่วคราว) → Error Reporting แสดง exception

---

### Group 1.2 — Excel (`fetchExcel`, `parseAndStore`)

**Lines:** `code.gs:707-905`
**Calls:** ~25 (มากที่สุด)

| Pattern | Count | Action |
|---|---|---|
| `Logger.log("→ ...")` (POST/GET step) | ~5 | → `console.log` |
| `Logger.log("✅ ...")` (file received) | ~2 | → `console.log` |
| `Logger.log("❌ ...")` (fetch error) | ~10 | → `console.error` |
| `Logger.log("❌ ...")` in catch | ~3 | → `console.error(e)` + structured |
| `Logger.log("   ...")` (debug info: response body, snippet) | ~5 | → `console.log` structured |

**Notable examples:**

```javascript
// Line 738-739 — POST response debug
Logger.log("   POST status: " + exportRes.getResponseCode());
Logger.log("   POST body: " + exportBody);
// →
console.log({step: "POST export", status: exportRes.getResponseCode(), body: exportBody});

// Line 790 — got HTML instead of Excel
Logger.log("❌ ได้ HTML แทน Excel: " + fileRes.getContentText().substring(0, 200));
// →
console.error({step: "fetchExcel GET", error: "Got HTML instead of Excel", snippet: fileRes.getContentText().substring(0, 200)});

// Line 898-902 — parseAndStore catch (delete temp)
Logger.log("   warn: ลบ temp ไม่สำเร็จ — " + e.message);
// → (already changed in round 4 to console.warn — verify)
```

**Verification:**
- Run `testApi` → no Logger.log output
- Trigger fetchExcel error (mock invalid URL) → check Cloud Logging severity=ERROR

---

### Group 1.3 — Fetch pipeline (`fetchAll`, `retryFetch`, `fetchModuleWithRetry`, helpers)

**Lines:** `code.gs:355-600` + `invalidateElderlyCache`, `scheduleRetry`, `cancelRetry`, `checkModuleOk`, `getLastUpdated`
**Calls:** ~35

| Function | Calls | Notes |
|---|---|---|
| `fetchAll` (355-410) | ~15 | lock acquired/failed, login, per-module status |
| `invalidateElderlyCache` (415-425) | 1 | cache invalidated |
| `scheduleRetry` (440-465) | ~3 | retry count, trigger ID |
| `cancelRetry` (470-480) | ~2 | trigger deleted |
| `retryFetch` (484-555) | ~10 | status check, lock, retry per module |
| `fetchModuleWithRetry` (562-600) | ~6 | per attempt log |

**Notable:**

```javascript
// Line 357 — main entry
Logger.log("▶ เริ่ม fetchAll() " + new Date().toLocaleString("th-TH"));
// →
console.log({step: "fetchAll start", time: new Date().toISOString()});

// Line 374 — lock fail
Logger.log("⚠️ fetchAll: ไม่ได้รับ lock — sync อื่นกำลังทำงาน ข้ามไป");
// →
console.warn({step: "fetchAll", warning: "Lock not acquired, another sync running"});

// Line 581 — catch block in fetchModuleWithRetry
Logger.log("❌ " + cfg.key + ": parse failed attempt " + attempt + " — " + e.message);
// →
console.error({module: cfg.key, attempt: attempt, error: e});   // ← Error object ไม่ใช่ string
```

**Verification:**
- Trigger `fetchAll` via Editor → Logger output ใช้ console format
- Run B6 (Sync All via sync.html) → terminal ยังแสดง logs (ผ่าน `runFetch` closure ที่ log ผ่าน `logEntry()`)

---

### Group 1.4 — SyncApi (`runFetch`, `runFetchModule`, `logEntry`, `validateModuleRegistry` IIFE)

**Lines:** `code.gs:1090-1280`
**Calls:** ~5

**Notable:**

```javascript
// Line 1139 — inside log() closure
function log(msg) {
  logs.push(logEntry(msg));
  Logger.log(msg);   // ← change to console.log
}

// Line 1096 — validateModuleRegistry IIFE warning
Logger.log("⚠️ MODULE_REGISTRY validation errors:\n  " + errs.join("\n  "));
// →
console.warn({step: "validateModuleRegistry", errors: errs});
```

**Verification:**
- Run B6 (Sync All) → terminal ยังแสดง logs เพราะใช้ `logEntry()` (UI log) ไม่ใช่ Logger.log โดยตรง
- ดู Stackdriver → logs มี severity INFO สำหรับขั้นตอนปกติ

---

### Group 1.5 — Client API + Sheet helpers

**Lines:** `code.gs:80-340` + `910-985`
**Calls:** ~15

| Function | Lines | Calls |
|---|---|---|
| `getNcdsJson`, `getCarbJson` | 80-90 | 0 |
| `getElderlyJson` | 92-190 | 4 (cache HIT/MISS + error) |
| `getElderlyScreened` | 232-325 | 4 (cache HIT, missing cols, error) |
| `formatBirthYear`, `maskName` | 195-225 | 0 (pure) |
| `buildResponse` | 325-348 | 0 |
| `writeToSheet` | 936-950 | 1 (error in catch) |
| `updateMetaStatus` | 953-985 | 1 (already console.error from round 4) |

**Notable:**

```javascript
// Line 184 — getElderlyJson catch
Logger.log("getElderlyJson error: " + e.message + "\n" + e.stack);
// →
console.error({module: "getElderlyJson", error: e});

// Line 256-257 — getElderlyScreened missing columns
Logger.log("Missing columns: " + missing.join(', '));
Logger.log("Available: " + Object.keys(colIdx).join(', '));
// →
console.error({step: "getElderlyScreened", missingColumns: missing, available: Object.keys(colIdx)});

// Line 948 — writeToSheet catch
Logger.log("writeToSheet error [" + sheetName + "]: " + e.message);
// → (this function throws e — caller catches; just add log)
console.error({module: "writeToSheet", sheet: sheetName, error: e});
throw e;   // existing re-throw
```

**Verification:**
- Run `testApi`, `testGetElderlyJson`, `testGetElderlyScreened` → ผ่าน

---

### Group 1.6 — Setup + Tests (`setCredentials`, `setupTrigger`, `test*`)

**Lines:** `code.gs:1290-1420`
**Calls:** ~12

**Approach:** Tests/Setup ใช้ `console.log` (ไม่ error เพราะเป็น info output)

**Special case:** `test*` functions ที่มี `Logger.log("STACK: " + e.stack)`:

```javascript
// Line 1367-1368 — testGetElderlyScreened catch
Logger.log("EXCEPTION: " + e.message);
Logger.log("STACK: " + e.stack);
// →
console.error({test: "testGetElderlyScreened", error: e});
```

**Verification:**
- Run `testResolveModules` → Logger ใช้ console API

---

## 📊 Total Count

| Group | Lines | Calls |
|---|---|---|
| 1.1 Auth | 620-700 | ~15 |
| 1.2 Excel | 707-905 | ~25 |
| 1.3 Fetch | 355-600 | ~35 |
| 1.4 SyncApi | 1090-1280 | ~5 |
| 1.5 ClientApi + Sheet | 80-340, 910-985 | ~15 |
| 1.6 Setup + Tests | 1290-1420 | ~12 |
| **Total** | | **~107** (101 actual) |

---

## 🔄 Execution Workflow (batch)

### Step 1: Branch safety
```bash
cd "C:/Users/9GotStory-Swift/Desktop/Local Disk/Dev/3Doctor"
git checkout -b refactor/phase-1-logger-migration
```

### Step 2: Migrate group by group
สำหรับแต่ละ group (1.1 → 1.6):
1. ใช้ IDE Find & Replace หรือ Edit tool
2. Save → `node --check code.gs` verify syntax
3. รัน smoke test ที่เกี่ยวข้อง (A1-A6)
4. `git commit -m "refactor: migrate Logger → console.* in <group>"`

### Step 3: Final verification (ก่อน deploy)
```bash
# ไม่มี Logger.log ค้าง
grep -c "Logger\.log" code.gs    # expected: 0

# Syntax check
node --check code.gs

# Run all tests
clasp push
# ใน Editor → run testResolveModules, testApi, testGetElderlyJson
```

### Step 4: Manual test full flow
- B1 (PIN ผิด)
- B6 (Sync All 4 modules)
- B7 (cache invalidation)
- A6 (getElderlyScreened pagination)

### Step 5: Deploy batch
```bash
clasp push
clasp version "v4.2.0 - Phase 1 Logger migration complete"
# Output: Created version 69

clasp redeploy "AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0" \
  --versionNumber 69 \
  --description "v4.2.0 - Logger migration"
```

### Step 6: Merge to master
```bash
git checkout master
git merge refactor/phase-1-logger-migration
git tag -a v4.2.0 -m "Phase 1: Logger → console.* migration"
git push origin master --tags   # ถ้ามี remote
```

---

## ⚠️ Risk + Mitigation

| Risk | Probability | Mitigation |
|---|---|---|
| Catch block แปลงผิด → Error Reporting ไม่ทำงาน | กลาง | Review ทุก catch block ก่อน commit |
| Stackdriver quota (50GB/day consumer) | ต่ำ | Monitor 7 วันแรก — ปัจจุบันใช้ < 1MB/day |
| `console.error(e.message)` โดย error (ทำให้ Error Reporting ไม่เห็น stack) | กลาง | Lint check: ใน catch block, arg แรกของ console.error ต้องเป็น Error object |
| User terminal (sync.html) แสดง log น้อยลง | ไม่มี | logEntry() ยังใช้อยู่ → UI log ไม่กระทบ |
| `Logger.log` ยังหลงเหลือในบางจุด | กลาง | grep `Logger\.log` หลัง batch → ต้องเป็น 0 |

---

## 🔄 Rollback Plan

ถ้ามีปัญหาหลัง deploy v4.2.0:

```bash
# Option 1: Rollback ผ่าน Apps Script
clasp redeploy "AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0" \
  --versionNumber 68 \
  --description "rollback to v4.1.0 (Logger migration issue)"

# Option 2: Git revert + redeploy
git revert <phase-1-merge-commit>
clasp push
clasp version "rollback to v4.1.0 code"
clasp redeploy "..." --versionNumber <new> --description "rollback"
```

---

## ✅ Success Criteria

หลัง deploy v4.2.0 + ทดสอบ 24 ชั่วโมง:

| # | Check | Target |
|---|---|---|
| 1 | `grep -c "Logger\.log" code.gs` | **0** |
| 2 | Manual test A1-A6 + B1, B6, B7 | ผ่านทั้งหมด |
| 3 | Cloud Logging มี entries ใหม่ที่ severity = INFO/WARNING/ERROR | มี |
| 4 | Cloud Error Reporting แสดง exception (เมื่อ trigger โดยเจตนา) | แสดง |
| 5 | Stackdriver usage < 100 MB/day | ✓ |
| 6 | Production sync UI ยังแสดง terminal logs | ✓ |
| 7 | Production dashboard ยังโหลดข้อมูลได้ | ✓ |

---

## 📋 Estimate

| Step | Effort |
|---|---|
| Group 1.1 Auth (15 calls) | 30 นาที |
| Group 1.2 Excel (25 calls) | 45 นาที |
| Group 1.3 Fetch (35 calls) | 60 นาที |
| Group 1.4 SyncApi (5 calls) | 15 นาที |
| Group 1.5 ClientApi + Sheet (15 calls) | 30 นาที |
| Group 1.6 Setup + Tests (12 calls) | 20 นาที |
| Verification + Deploy | 30 นาที |
| **Total** | **~3.5 ชั่วโมง** |

---

## 📚 Context7 refs

- [Logging guide](https://developers.google.com/apps-script/guides/logging)
- [console reference](https://developers.google.com/apps-script/reference/base/console)
- [Error Reporting](https://developers.google.com/apps-script/guides/logging#error_reporting)
- [Check Direct Group Membership](https://developers.google.com/apps-script/migration/groups-cig) — pattern สำหรับ catch block

---

## ⏭️ Next Action

เมื่อไฟล์ plan นี้ approved:
1. สร้าง git branch `refactor/phase-1-logger-migration`
2. Execute group 1.1 → 1.6 ตามลำดับ
3. Batch verify + deploy v4.2.0
