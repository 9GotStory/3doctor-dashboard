# 🏗️ Refactor Plan — `code.gs` → Modular Architecture

> **Created:** 2026-07-16
> **Status:** 🟡 Planning
> **Target:** `code.gs` (1,420 บรรทัด) → multi-file project
> **Prerequisite:** bug ALL fix + 4 recheck rounds deployed + manual tests passed (A1–A6, B1, B6, B7, C1)

---

## 📌 ภาพรวม

หลังผ่านการแก้ bug ALL และ recheck 4 รอบ `code.gs` มีขนาด **1,420 บรรทัด** ในไฟล์เดียว ปัจจุบันใช้งานได้ production-ready แต่มี debt ที่ค้างจากการ defer:

| Issue | Severity | Reason defer |
|---|---|---|
| `Logger.log` → `console.log` (~30+ calls) | 🟡 Medium | scope ใหญ่ เปลี่ยนทีเดียวยาก rollback |
| Single-file monolith | 🟡 Medium | ต้อง setup tooling ก่อน (clasp + git) |
| `Object.freeze` verbose (deepFreeze helper) | 🟢 Minor | cosmetic |
| `logEntry` format date ทุกครั้ง | 🟢 Minor | micro-optimization |
| Broader exception guards | 🟢 Minor | hardening |

Plan นี้แบ่งเป็น **5 phases** เรียงตาม dependency + risk — แต่ละ phase ทำเสร็จ deploy ได้เลย ไม่ต้องรอ phase ถัดไป

---

## 🎯 เป้าหมายหลัก

| # | เป้าหมาย | วัดผลอย่างไร |
|---|---|---|
| G1 | **Maintainability** — นักพัฒนาใหม่หา function ได้ภายใน 30 วินาที | file structure ชัดเจน |
| G2 | **Testability** — run unit tests ได้ไม่ต้อง sync จริง | test coverage ≥ 60% ของ logic |
| G3 | **Observability** — logs ไป Stackdriver + ค้นหาได้ | Logger.log → console.log 100% |
| G4 | **Rollback safety** — ทุก change สามารถ revert ได้ภายใน 1 นาที | git repo + version tag |
| G5 | **No regression** — manual test A/B/C ยังผ่านทุกครั้งหลัง refactor | run test suite ก่อน deploy |

---

## 📐 File Structure เป้าหมาย (Phase 2 deliverable)

```
3Doctor/
├── .clasp.json              ← clasp CLI config (Phase 0)
├── .gitignore               ← exclude .clasp.json secrets
├── appsscript.json          ← Apps Script manifest
├── README.md                ← setup + deploy guide
├── code.gs                  ← ← ← legacy file — ลบหลัง Phase 2
├── index.html
├── sync.html
├── docs/
│   ├── SYSTEM_REVIEW.md
│   ├── BUG_ALL_FIX_PLAN.md
│   ├── REFACTOR_PLAN.md    ← (ไฟล์นี้)
│   └── MANUAL_TEST_PLAN.md
└── src/                     ← ← ← new modular source
    ├── Config.gs            ← CONFIG, SYNC_PIN, MODULE_REGISTRY, MODULE_GROUPS
    ├── Entry.gs             ← doGet()
    ├── ClientApi.gs         ← getNcdsJson, getCarbJson, getElderlyJson, getElderlyScreened, buildResponse, formatBirthYear, maskName
    ├── Fetch.gs             ← fetchAll, retryFetch, fetchModuleWithRetry, fetchAndStore
    ├── Retry.gs             ← scheduleRetry, cancelRetry, checkModuleOk, invalidateElderlyCache, getLastUpdated
    ├── Auth.gs              ← doLogin, extractCookies, buildCookieHeader
    ├── Excel.gs             ← fetchExcel, parseAndStore
    ├── Sheet.gs             ← writeToSheet, updateMetaStatus, getMetaValue, getOrCreateFolder
    ├── SyncApi.gs           ← getSyncStatus, runFetch, runFetchModule, logEntry, resolveModules, validateModuleRegistry
    ├── Setup.gs             ← setCredentials, setupTrigger
    ├── Tests.gs             ← test* functions
    └── Utils.gs             ← deepFreeze, maskPII (helpers)
```

**Apps Script quirk:** ไฟล์ .gs ทุกไฟล์ใน project จะถูก merge เข้าด้วยกันตอน runtime — ฉะนั้น function ทุกตัว global อยู่แล้ว ไม่ต้อง import/export

---

## 🚦 Phase 0 — Tooling Setup (1–2 วัน)

### 🎯 เป้าหมาย
ทำให้ทุกการเปลี่ยนแปลงสามารถ commit + rollback ได้ ก่อนเริ่ม refactor — **ทั้ง code และ data**

### 📋 Steps

#### 0.1 Pre-refactor Backup (CRITICAL — ทำก่อนทุกอย่าง)

```bash
# Backup code ทั้งโฟลเดอร์
cp -r "C:/Users/9GotStory-Swift/Desktop/Local Disk/Dev/3Doctor" \
      "C:/Users/9GotStory-Swift/Desktop/Local Disk/Dev/3Doctor.backup-pre-refactor"
```

**Backup Google Sheet data:**
- เปิด Spreadsheet ใน Drive → File → Make a copy → ตั้งชื่อ `3Doctor_backup_yyyy-mm-dd`
- เก็บไว้ 30 วัน (ก่อนถึงเวลา delete ตาม PDPA retention)

#### 0.2 Install clasp CLI

```bash
npm install -g @google/clasp
clasp login  # ล็อกอิน Google account (ใช้ account เดียวกับที่เป็นเจ้าของ Apps Script)
```

#### 0.3 Init git repo

```bash
cd "C:/Users/9GotStory-Swift/Desktop/Local Disk/Dev/3Doctor"
git init
git config user.name  "Your Name"
git config user.email "your@email.com"
```

#### 0.4 Create `.gitignore`

```
.clasp.json          # มี scriptId — sensitive
*.bak                # backup files
node_modules/
*.log
```

#### 0.5 Create `.clasp.json`

```json
{
  "scriptId": "<YOUR_SCRIPT_ID>",
  "rootDir": "."
}
```

หา scriptId จาก Apps Script Editor → ⚙ Project Settings → Script ID

#### 0.6 ตรวจ `appsscript.json` (manifest)

ไฟล์นี้ควรมีอยู่แล้ว (สร้างโดย clasp) — เช็ค fields สำคัญ:

```json
{
  "timeZone": "Asia/Bangkok",
  "webapp": {
    "access": "ANYONE_ANONYMOUS",     // ← dashboard สาธารณะ (PDPA)
    "executeAs": "USER_DEPLOYING"      // ← ทำงานในฐานะเจ้าของ (ใช้ credential ใน ScriptProperties)
  },
  "exceptionLogging": "STACKDRIVER",   // ← สำคัญสำหรับ Phase 1
  "runtimeVersion": "V8"
}
```

⚠️ ถ้า `access` ไม่ใช่ `ANYONE_ANONYMOUS` → dashboard จะเข้าไม่ได้!
⚠️ ถ้า `executeAs` ผิด → fetchAll ใช้ credential ไม่ได้

#### 0.7 Download current code

```bash
# Backup local ก่อน (เผื่อ pull พัง)
git add . && git commit -m "backup: local code before clasp pull"

# Pull จาก Apps Script
clasp pull
# ถ้ามี conflict → ใช้ local version (git checkout -- .) แล้ว clasp push แทน
```

#### 0.8 First commit + Version

```bash
git add .
git commit -m "chore: init repo with bug ALL fix + best practices (v4.1.0)"
git tag v4.1.0
```

#### 0.9 สร้าง Apps Script Version (snapshot ที่ผู้ใช้จะใช้จริง)

```bash
clasp version "v4.1.0 - bug ALL fix + 4 recheck rounds"
# Output: Created version 1.
```

#### 0.10 สร้าง Deployment (release URL)

```bash
# ดู deployment ปัจจุบันก่อน
clasp deployments
# Output: <deploymentId> @HEAD (หรือเลข version)

# ถ้ายังไม่มี deployment สำหรับ production:
clasp deploy 1 "production v4.1.0"
# Output: Deployed as https://script.google.com/macros/s/<deploymentId>/exec

# เก็บ URL นี้ไว้! เป็น URL ที่ผู้ใช้เข้าจริง
```

⚠️ **ความสำคัญ:** `/exec` = production, `/dev` = development (test only)

### 📋 Deploy/Update workflow (ใช้ตลอด refactor)

ทุกครั้งที่ต้องการ deploy code ใหม่:

```bash
# 1. Push code
clasp push

# 2. สร้าง version ใหม่
clasp version "vX.Y.Z - <description>"

# 3. Redeploy แทนที่ version เดิม
clasp redeploy <deploymentId> <newVersionId> "vX.Y.Z"
```

### ✅ Verification (Phase 0)
- [ ] `git log` แสดง commit แรก
- [ ] `clasp status` บอก script ID ถูกต้อง
- [ ] `clasp versions` แสดงอย่างน้อย 1 version
- [ ] `clasp deployments` แสดง production deployment
- [ ] Production URL (`/exec`) เข้าได้ + Sync All ทำงาน
- [ ] Spreadsheet backup อยู่ใน Drive

### ⚠️ Risk + Mitigation
| Risk | Mitigation |
|---|---|
| `clasp pull` overwrite local | commit local ก่อน pull เสมอ |
| Auth scope เปลี่ยน → user ต้อง re-authorize | deploy ใน `/dev` URL ก่อน test → แล้วค่อย promote ไป `/exec` |
| ลืมเปลี่ยน `/dev` → `/exec` | production URL บันทึกไว้ใน README.md |
| Backup sheet ลืมลบ | calendar reminder หลัง 30 วัน |

### 📚 Context7 refs
- [clasp guide](https://developers.google.com/apps-script/guides/clasp) — version/deploy workflow
- [Deployments vs Versions](https://developers.google.com/apps-script/concepts/deployments) — concept clarification

---

## 🚦 Phase 1 — Logger Migration (1–2 วัน)

### 🎯 เป้าหมาย
Logger.log → console.log/error/warn ทั้งไฟล์ → ใช้ Stackdriver Logging + Cloud Error Reporting

⚠️ **Phase 1 ต้องทำก่อน Phase 2** (sequential) — ไม่ใช่ parallel เพราะถ้า split ก่อน → Logger migration ต้องทำใน 12 ไฟล์ (double work)

### 📋 Strategy

**ทำทีละกลุ่ม function** (group ละ ~10-25 Logger calls) → test แต่ละกลุ่มก่อนไปต่อ:

| Group | Functions | Logger count |
|---|---|---|
| 1.1 | Auth (doLogin, extractCookies) | ~10 |
| 1.2 | Excel (fetchExcel, parseAndStore) | ~15 |
| 1.3 | Fetch (fetchAll, retryFetch, fetchModuleWithRetry) | ~25 |
| 1.4 | SyncApi (runFetch, runFetchModule) | ~20 |
| 1.5 | Client API + Sheet helpers | ~10 |

### 🔄 Mapping rules (IMPORTANT — catch block ต่างจาก log ทั่วไป)

#### ทั่วไป (Logger.log)

| Pattern เดิม | Pattern ใหม่ | เหตุผล |
|---|---|---|
| `Logger.log("✅ ...")` | `console.log("✅ ...")` | INFO level |
| `Logger.log("❌ ...")` | `console.error("❌ ...")` | ERROR level |
| `Logger.log("⚠️ ...")` | `console.warn("⚠️ ...")` | WARNING level |
| `Logger.log("→ ...")` | `console.log("→ ...")` | DEBUG level |
| `Logger.log(obj)` | `console.log({module, ...obj})` | structured logging |

#### Catch block (ต้องส่ง Error object ไม่ใช่ string)

```javascript
// ❌ OLD — ไม่ trigger Error Reporting
} catch (e) {
  Logger.log("STACK: " + e.stack);
  Logger.log("Error: " + e.message);
}

// ✅ NEW — Error Reporting ทำงานอัตโนมัติ
} catch (e) {
  console.error(e);   // ← ส่ง Error object ไม่ใช่ string → Stackdriver รู้จัก stack trace
  // หรือถ้าอยากใส่ context:
  console.error({module: "fetchAll", error: e.message, stack: e.stack});
}
```

→ **กฎ:** ใน catch block → `console.error(e)` เสมอ ไม่ใช่ `console.error(e.message)`

### 📋 Steps (per group)

1. ใน `code.gs` (ยังไม่ split)
2. IDE Find & Replace ทีละ pattern:
   - `Logger\.log\("(✅|🎉) → console.log("$1`
   - `Logger\.log\("(❌|🚨) → console.error("$1`
   - `Logger\.log\("(⚠️|⛔) → console.warn("$1`
3. แยดู catch blocks ทุกอัน — แปลงเป็น `console.error(e)`
4. **Save** → `clasp push`
5. รัน function → ดู Executions log ว่า severity level ถูก
6. รัน manual test A1-A6 → ยืนยันไม่ break
7. `git commit -m "refactor: migrate Logger → console.<level> in <group>"`
8. `clasp version "<group> migrated"` → ถ้า deploy production ใช้ `clasp redeploy`

### ✅ Verification (per group)
- [ ] Stackdriver Executions log แสดง severity ถูก (INFO/WARNING/ERROR)
- [ ] ทดสอบ trigger error (เช่น ลบ credential ชั่วคราว) → Error Reporting แสดงใน [Cloud Error Reporting console](https://console.cloud.google.com/errors)
- [ ] Manual test A1-A6 ยังผ่าน
- [ ] `grep "Logger.log" code.gs` → count ลดลง

### ⚠️ Risk + Mitigation
| Risk | Mitigation |
|---|---|
| Stackdriver quota (50GB/project/day consumer) | เช็ค Cloud Logging usage หลัง 24 ชม. ถ้าเกิน 1GB → เพิ่ม log sampling |
| Catch block แปลงผิด → Error Reporting ไม่ทำงาน | code review ทุก catch block ก่อน commit |
| `console.error(e.message)` โดยไม่ได้ส่ง object | lint rule: ตรวจว่า arg แรกของ `console.error` ใน catch เป็น Error object |

### 📚 Context7 refs
- [Logging guide](https://developers.google.com/apps-script/guides/logging)
- [console reference](https://developers.google.com/apps-script/reference/base/console)
- [Error Reporting](https://developers.google.com/apps-script/guides/logging#error_reporting) — pattern จาก Check Direct Group Membership sample

---

## 🚦 Phase 2 — File Split (2–3 วัน)

### 🎯 เป้าหมาย
`code.gs` 1,420 บรรทัด → 12 ไฟล์ ~100–200 บรรทัด each (ดู structure ด้านบน)

### 📋 Strategy

**Atomic unit principle:** ย้าย function ที่อ้างอิงกันเป็นชุดเดียวกัน — ไม่แยกเพราะจะทำให้ cross-file reference พังชั่วคราวระหว่าง transition

### 📋 Pre-flight check (ก่อนเริ่ม)

```bash
# 1. เช็ค global scope collision ก่อน split
grep -E "^(function|const|var) " code.gs | sort | uniq -d
# ↑ ถ้ามี output → แก้ก่อนเริ่ม Phase 2

# 2. ดู function ที่ยังไม่ได้ใช้ (dead code candidates)
grep -E "^function " code.gs | wc -l
# นับแล้วเทียบกับ callers — ถ้า function ไม่ถูกเรียกเลย → remove ใน Phase 3
```

### 📋 Order (atomic units, low → high risk)

| Step | ไฟล์ใหม่ | ย้าย atomic unit | Risk |
|---|---|---|---|
| 2.1 | `Config.gs` | **CONFIG + MODULE_REGISTRY + MODULE_GROUPS + validateModuleRegistry + resolveModules + IIFE validateOnLoad** (ทั้งชุดเลย) | ต่ำ |
| 2.2 | `Utils.gs` | deepFreeze, maskPII (ใหม่ใน Phase 3) | ต่ำ |
| 2.3 | `Entry.gs` | doGet | ต่ำ |
| 2.4 | `Auth.gs` | doLogin + extractCookies + buildCookieHeader (atomic) | ต่ำ |
| 2.5 | `Sheet.gs` | writeToSheet, updateMetaStatus, getMetaValue, getOrCreateFolder, getLastUpdated | ต่ำ |
| 2.6 | `Excel.gs` | fetchExcel + parseAndStore (atomic — ใช้ร่วมกัน) | กลาง — มี Drive API |
| 2.7 | `ClientApi.gs` | getNcdsJson, getCarbJson, getElderlyJson, getElderlyScreened, buildResponse, formatBirthYear, maskName | กลาง |
| 2.8 | `Retry.gs` | scheduleRetry, cancelRetry, checkModuleOk, invalidateElderlyCache | กลาง — trigger logic |
| 2.9 | `Fetch.gs` | fetchAll, retryFetch, fetchModuleWithRetry (atomic) | สูง — main pipeline |
| 2.10 | `SyncApi.gs` | getSyncStatus, runFetch, runFetchModule, logEntry | สูง — UI sync |
| 2.11 | `Setup.gs` | setCredentials, setupTrigger | ต่ำ |
| 2.12 | `Tests.gs` | test* functions | ต่ำ — ไม่ใช่ production |
| 2.13 | ลบ `code.gs` (empty) | — | cleanup |

### 📋 Steps (per file)

1. สร้างไฟล์ใหม่ `src/<Name>.gs`
2. คัดลอก atomic unit จาก code.gs → ไฟล์ใหม่
3. **ตรวจ dependencies ที่จะขาด**: function ในไฟล์ใหม่อ้างอะไรที่ยังอยู่ใน code.gs ไหม? (OK เพราะ Apps Script global scope — แต่ต้องย้ายให้ครบในท้ายที่สุด)
4. ลบ code เดิมออกจาก code.gs
5. `clasp push` + รัน `testResolveModules` + `testApi`
6. รัน manual test subset: **B6 (Sync All) + B7 (cache)** ทุกครั้ง
7. `git commit -m "refactor: extract <Name>.gs from code.gs"`
8. `clasp version "post-<Name>.gs"`

### ✅ Verification (per file)
- [ ] `clasp push` สำเร็จ (no syntax error)
- [ ] Apps Script Editor เห็นไฟล์ใหม่ (refresh ถ้าจำเป็น)
- [ ] `testResolveModules` ผ่าน
- [ ] `testApi` ผ่าน
- [ ] B6 Sync All ผ่าน (terminal แสดง 4 modules)
- [ ] B7 cache invalidation ผ่าน
- [ ] `code.gs` ขนาดลดลง (check line count)

### ⚠️ Risk + Mitigation
| Risk | Mitigation |
|---|---|
| Global scope collision | pre-flight grep `uniq -d` ก่อน |
| IDE ไม่ reload | refresh Apps Script Editor tab |
| ลืมย้าย helper | `testApi` จะ crash ถ้า function หาย |
| Order ในไฟล์สำคัญไหม | Apps Script V8 hoists function declarations → order ไม่สำคัญ |
| **Auth scope change** | deploy `/dev` ก่อน test → ถ้า user ต้อง re-authorize จะได้รู้ก่อน |
| **Web app URL เปลี่ยน** | ใช้ `clasp redeploy` ไม่ใช่ `clasp deploy` (deployment ID เดิม = URL เดิม) |

### 📚 Context7 refs
- [Apps Script clasp multi-file](https://developers.google.com/apps-script/guides/clasp) — local/remote structure

---

## 🚦 Phase 3 — Helpers & Cleanup (1 วัน)

### 🎯 เป้าหมาย
ลด code duplication + เพิ่ม defense in depth + ลบ dead code

### 📋 Tasks

#### 3.1 `deepFreeze` helper (Utils.gs)
```javascript
function deepFreeze(obj) {
  Object.keys(obj).forEach(function(key) {
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      deepFreeze(obj[key]);
    }
  });
  return Object.freeze(obj);
}
```

Apply:
```javascript
// Config.gs
const CONFIG = deepFreeze({ ... });
const MODULE_REGISTRY = deepFreeze({ ... });
const MODULE_GROUPS = deepFreeze({
  NCDS: ["NCDS"],           // ← ไม่ต้อง Object.freeze ทุก array อีก
  ...
});
```

#### 3.2 `logEntry` cleanup
```javascript
// SyncApi.gs
function logEntry(msg) {
  return {
    time: new Date().toLocaleTimeString('th-TH', { hour12: false }),
    msg:  msg,
  };
}
```
→ ใช้ native V8 Date API แทน Apps Script `Utilities.formatDate` (faster, ลด API calls)

#### 3.3 `maskPII` helper (Utils.gs) — ครอบคลุม PII ทุกประเภท

```javascript
/**
 * maskPII(text) — mask ข้อมูลส่วนบุคคลก่อน log
 * ครอบคลุม: เลขบัตร 13 หลัก, เบอร์โทร, ชื่อ-นามสกุล (ใน JSON)
 */
function maskPII(text) {
  if (typeof text !== 'string') text = JSON.stringify(text);
  return text
    .replace(/\d{13}/g, 'XXXXXXXXXXXXX')                    // เลขบัตร 13 หลัก
    .replace(/"\d{10}"/g, '"XXXXXXXXXX"')                    // เบอร์โทร (ใน JSON)
    .replace(/"ชื่อ-นามสกุล":"[^"]+"/g, '"ชื่อ-นามสกุล":"[REDACTED]"')
    .replace(/"เลขบัตรประชาชน":"[^"]+"/g, '"เลขบัตรประชาชน":"[REDACTED]"');
}

// ตัวอย่างการใช้งาน:
console.log("getElderlyJson result: " + maskPII(result).substring(0, 200));
```

**สำคัญ:** ใช้ `maskPII()` ในทุกที่ที่ log ข้อมูล records จาก Sheet

#### 3.4 ลบ dead code

```bash
# หา function ที่ไม่ถูกเรียก
grep -E "^function " src/*.gs | awk -F'[ (]' '{print $2}' | while read fn; do
  count=$(grep -r "$fn" src/ --include='*.gs' | wc -l)
  if [ "$count" -le 1 ]; then
    echo "DEAD CODE: $fn (defined but never called)"
  fi
done
```

**Known dead code:**
- `fetchAndStore()` — alias สำหรับ backward compat (ลบถ้าไม่มี caller ในไฟล์อื่น)
- `getOrCreateFolder()` — ไม่ได้ใช้ใน production code

**Steps:**
1. grep ทุก caller — ถ้า 0 → ลบ
2. ถ้ามี caller ใน `Tests.gs` เท่านั้น → ย้ายไป Tests.gs (mark as test helper)

#### 3.5 ลบ `// TODO`, `// FIXME` comments
- grep ทั้งหมด → address หรือสร้าง issue ใน git

### ✅ Verification
- [ ] `testResolveModules`, `testApi` ยังผ่าน
- [ ] `MODULE_REGISTRY.NCDS.url = "X"` → throw (deepFreeze ทำงาน)
- [ ] รัน `testGetElderlyJson` → Logger ไม่แสดง PII จริง (ใช้ `maskPII`)
- [ ] `grep -E "^function " src/*.gs | wc -l` → ลดลง (dead code removed)

---

## 🚦 Phase 4 — Test Framework (2–4 วัน)

### 🎯 เป้าหมาย
เพิ่ม unit tests ที่รันเร็ว (ไม่ต้อง sync จริง) → run ได้ก่อนทุก deploy

⚠️ **Phase 4 ต้องทำหลัง Phase 2** — ถ้าทำก่อน split → tests อ้าง file structure เดิม → ต้อง rewrite ใหม่

### 📋 Strategy

#### 4.1 Setup `Tests.gs` ใหม่
```javascript
// Tests.gs
function runAllTests() {
  var results = [];
  results.push({ name: 'resolveModules_ALL', pass: testResolveAll() });
  results.push({ name: 'resolveModules_invalid', pass: testResolveInvalid() });
  results.push({ name: 'validateModuleRegistry', pass: testValidateRegistry() });
  results.push({ name: 'formatBirthYear', pass: testFormatBirthYear() });
  results.push({ name: 'maskName', pass: testMaskName() });
  results.push({ name: 'maskPII', pass: testMaskPII() });
  // ... more

  var passed = results.filter(r => r.pass).length;
  var failed = results.length - passed;
  Logger.log("=== TEST RESULTS ===");
  Logger.log("✅ Passed: " + passed + " / " + results.length);
  results.filter(r => !r.pass).forEach(r => Logger.log("❌ " + r.name));

  if (failed > 0) {
    throw new Error(failed + " tests failed");
  }
}

function assertEquals(expected, actual) {
  return JSON.stringify(expected) === JSON.stringify(actual);
}
```

#### 4.2 แยก pure functions จาก Apps Script services

ปัจจุบัน `getElderlyJson()` ผสม logic + Sheet API → test ยาก
Refactor เป็น 2 ส่วน:
```javascript
// ClientApi.gs — pure logic (test ได้)
function aggregateScreened(rows, headers) {
  var colIdx = {};
  headers.forEach(function(h, i) { if (h) colIdx[h] = i; });
  // ... pure function ไม่มี SpreadsheetApp
  return { tambons, dimCounts, normalCount, riskCount };
}

// caller — Apps Script service (integration test เท่านั้น)
function getElderlyJson() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(...);
  var rows = sheet.getRange(...).getValues();
  var summary = aggregateScreened(rows, headers);  // ← pure ที่ test ได้
  ...
}
```

#### 4.3 Coverage target (วัดได้จริง)

| Category | Functions | Target | วัดอย่างไร |
|---|---|---|---|
| Pure logic | formatBirthYear, maskName, aggregateScreened, resolveModules, validateModuleRegistry, maskPII | **100%** | count: `test* functions` ≥ `pure functions` |
| Cookie parsing | extractCookies, buildCookieHeader | **80%** | at least 2 test cases each |
| Sheet helpers | writeToSheet, updateMetaStatus | **60%** | manual (ใช้ test spreadsheet) |
| Integration | doLogin, fetchExcel | manual | มีอยู่แล้วใน A4 |

#### 4.4 CI integration — auto-run ก่อน deploy

```bash
# สร้าง script deploy.sh
#!/bin/bash
set -e

echo "=== Running tests ==="
clasp run -F runAllTests

echo "=== Tests passed, deploying ==="
clasp push
clasp version "$1"
# clasp redeploy <deploymentId> <versionId> "$1"
```

**Optional:** GitHub Actions trigger ทุก push → รัน `clasp run -F runAllTests`

#### 4.5 Time trigger — auto-test ทุกเช้า

```javascript
// Setup.gs
function setupTestTrigger() {
  ScriptApp.newTrigger('runAllTests')
    .timeBased()
    .everyDays(1).atHour(7)  // ทุกเช้า 7 โมง
    .create();
}
```

→ ถ้า test fail → Stackdriver Error Reporting แจ้ง → fix ก่อน user เจอ

### ✅ Verification
- [ ] `runAllTests` รันเสร็จใน < 5 วินาที
- [ ] มี ≥ 10 unit tests ครอบ pure functions ทั้งหมด
- [ ] `deploy.sh` ทำงาน → tests fail = ไม่ deploy
- [ ] Stackdriver มี log ทุกเช้าจาก time trigger

### 📚 Context7 refs
- [clasp run function](https://developers.google.com/apps-script/guides/clasp) — `clasp run -F`

---

## 🚦 Phase 5 — Production Hardening (ongoing, optional)

### 🎯 เป้าหมาย
เพิ่ม observability + alerting + resilience — **ส่วนใหญ่ optional** ทำตาม priority

### 📋 Priority Order

| Priority | Task | Effort | ROI |
|---|---|---|---|
| 🥇 สูง | 5.1 LINE Notify (sync fail alert) | 2 ชม. | รู้ปัญหาทันที |
| 🥇 สูง | 5.2 Health check endpoint | 1 ชม. | uptime monitoring |
| 🥈 กลาง | 5.3 Weekly backup Sheet → Drive | 2 ชม. | disaster recovery |
| 🥉 ต่ำ (optional) | 5.4 PWA + service worker | 1–2 วัน | UX improvement |
| 🥉 ต่ำ (optional) | 5.5 Firestore migration | 1 สัปดาห์+ | เฉพาะ data โต > 100k rows |

### 📋 Tasks

#### 5.1 Alerting — LINE Notify เมื่อ sync fail

**Setup ครั้งเดียว:**
```javascript
// รันผ่าน Apps Script Editor → setLINEtoken()
function setLINEtoken() {
  var ui = SpreadsheetApp.getUi();
  var res = ui.prompt('LINE Notify Token', 'กรอก token จาก https://notify-bot.line.me/:', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().setProperty('LINE_TOKEN', res.getResponseText().trim());
  ui.alert('✅ บันทึก LINE token แล้ว');
}
```

**Implementation:**
```javascript
// Alert.gs (ไฟล์ใหม่)
function notifyLine(message) {
  var token = PropertiesService.getScriptProperties().getProperty('LINE_TOKEN');
  if (!token) {
    console.warn('LINE_TOKEN not set — รัน setLINEtoken() ก่อน');
    return;
  }
  try {
    UrlFetchApp.fetch('https://notify-api.line.me/api/notify', {
      method: 'post',
      headers: { Authorization: 'Bearer ' + token },
      payload: { message: message },
      muteHttpExceptions: true,
    });
  } catch (e) {
    console.error({module: 'notifyLine', error: e});
  }
}

// ใช้ใน retryFetch เมื่อ retry count >= MAX
if (retryCount >= CONFIG.RETRY_MAX) {
  notifyLine('🚨 3Doctor sync ล้มเหลว ' + CONFIG.RETRY_MAX + ' ครั้ง — ตรวจสอบด่วน\n' +
             'Modules: ' + failedModules.join(', ') + '\n' +
             'ดูรายละเอียด: https://script.google.com/.../executions');
}
```

#### 5.2 Health check endpoint

```javascript
// Entry.gs
function doGet(e) {
  if (e.parameter.page === 'health') {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      version: '4.2.0',
      modules: Object.keys(MODULE_REGISTRY).length,
      lastFetch: getMetaValue(CONFIG.NCDS_META_KEY + '_updatedAt'),
      uptime_status: checkModuleOk(CONFIG.NCDS_META_KEY) ? 'healthy' : 'degraded',
    })).setMimeType(ContentService.MimeType.JSON);
  }
  // ... existing code (index/sync pages)
}
```

→ ใช้กับ external uptime monitor (เช่น UptimeRobot, BetterStack)

#### 5.3 Weekly backup Sheet → Drive

```javascript
// Backup.gs
function backupSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var driveFile = DriveApp.getFileById(ss.getId());
  var dateStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  var backup = driveFile.makeCopy('3Doctor_backup_' + dateStr);

  // ย้ายไปโฟลเดอร์ Backup
  var folder = getOrCreateBackupFolder();
  backup.moveTo(folder);

  // ล้าง backup เก่ากว่า 30 วัน (PDPA retention)
  var thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  folder.getFiles().forEach(function(f) {
    if (f.getDateCreated() < thirtyDaysAgo) f.setTrashed(true);
  });

  console.log('Backup created: ' + backup.getName());
}

function setupBackupTrigger() {
  ScriptApp.newTrigger('backupSheet')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(2)  // เช้าตรู่ 2 โมง
    .create();
}
```

#### 5.4 PWA + service worker (OPTIONAL — internal tool)
เฉพาะถ้า:
- User เปิด dashboard บนมือถือบ่อย
- ต้องการ offline access

#### 5.5 Firestore migration (OPTIONAL — เฉพาะ data โต)
**เกณฑ์ migration:**
- ปัจจุบันมี 11,985 elderly records + ~1,574 NCDs = ~13,500 rows
- ถ้าโตถึง **100,000+ rows** → ค่อย migrate
- ก่อนถึงเกณฑ์ → Sheet ยังเพียงพอ + ใช้งานง่ายกว่า

### ✅ Verification (per task)
- 5.1: จำลอง sync fail → LINE ได้รับข้อความ
- 5.2: `?page=health` คืน JSON status
- 5.3: รอ trigger อาทิตย์หน้า → Drive มี backup + backup เก่าถูกลบ

---

## 📊 Timeline รวม

| Phase | Effort (full-time) | Effort (part-time) | Risk | Dependency |
|---|---|---|---|---|
| 0 — Tooling | 1–2 วัน | 3–4 วัน | ต่ำ | — |
| 1 — Logger migration | 1–2 วัน | 3–5 วัน | ต่ำ | Phase 0 |
| 2 — File split | 2–3 วัน | 1 สัปดาห์ | กลาง | Phase 0 + **Phase 1** (sequential) |
| 3 — Helpers | 1 วัน | 2–3 วัน | ต่ำ | Phase 2 |
| 4 — Tests | 2–4 วัน | 1 สัปดาห์ | ต่ำ | Phase 2 |
| 5 — Hardening (optional) | ongoing | ongoing | กลาง | Phase 4 |

**Total (full-time):** 7–12 วัน + ongoing
**Total (part-time):** 3–5 สัปดาห์ + ongoing

---

## 🌳 Phase Dependency Tree

```
Phase 0 (Tooling: git + clasp)
    │
    ├──→ Phase 1 (Logger migration) ──→ Phase 2 (File split)
    │                                       │
    │                                       ├──→ Phase 3 (Helpers)
    │                                       │
    │                                       └──→ Phase 4 (Tests)
    │                                                │
    └────────────────────────────────────────→ Phase 5 (Hardening, optional)
                                                 ↑
                                           (ทำได้หลัง Phase 4)
```

**Rules:**
- Phase 0 ต้องทำก่อนทุกอย่าง
- Phase 1 ทำก่อน Phase 2 (sequential — ไม่ใช่ parallel)
- Phase 2 ทำก่อน Phase 3 + 4 (เพราะแยก pure logic ต้องรู้ file structure สุดท้าย)
- Phase 5 แต่ละ task อิสระ ทำตาม priority ได้

---

## 🎯 Success Metrics — จะรู้ได้อย่างไรว่า refactor "สำเร็จ"?

หลัง phase สุดท้ายที่ทำ → รอ **14 วัน** แล้วเช็ค:

| Metric | Target | วัดอย่างไร |
|---|---|---|
| 🔴 Production incidents | **0** critical bugs | ไม่มี user report + ไม่มี error ใหม่ใน Stackdriver |
| 🟡 Auto-trigger reliability | ≥ 95% success rate | ดู Executions → filter "fetchAll" → success/total |
| 🟢 Dashboard response time | < 3 วิใน cache HIT | manual test บนมือถือ |
| 🟢 Test coverage | ≥ 10 unit tests ที่ runAllTests ผ่าน | `clasp run -F runAllTests` |
| 🟢 Codebase ขนาด | `code.gs` หายไป / ≤ 50 บรรทัด | `wc -l code.gs` (ควร 404 หรือ empty) |
| 🟢 Files per concern | 1 file ต่อ domain | `ls src/*.gs` แสดง 12 ไฟล์ |

---

## 📢 Communication Plan — แจ้ง user ก่อน breaking changes

| เหตุการณ์ | ช่องทาง | lead time |
|---|---|---|
| Deploy version ใหม่ (production) | แจ้งในไลน์กลุ่ม สสอ. | 1 ชม. ก่อน |
| Web app URL เปลี่ยน | update bookmark + แจ้ง | 3 วันก่อน |
| Expected downtime > 5 นาที | แจ้ง + เลื่อนเป็นกลางคืน | 1 วันก่อน |
| หลัง deploy เสร็จ | ทดสอบ + ยืนยันในไลน์ | ทันที |

**Stakeholders:** สสอ.สอง admin, อสม. ผู้ใช้ dashboard

---

## 🔄 Rollback Runbook — ทุกสถานการณ์

### กรณี 1: Code bug หลัง deploy
```bash
# หา last working version
clasp versions

# Redeploy version เดิม (URL ไม่เปลี่ยน)
clasp redeploy <deploymentId> <lastWorkingVersionId> "rollback: bug in vX.Y.Z"
```

### กรณี 2: Sheet พัง (ข้อมูลหาย)
```
1. ไปที่ Drive → ค้นหา "3Doctor_backup_*"
2. เลือก backup ล่าสุด → Open
3. ใช้ Apps Script Editor → Run > "makeBackupActive"
   (function ที่ copy ข้อมูลจาก backup ไปยัง sheet จริง)
4. runFetch ใหม่เพื่อ refresh ข้อมูล
```

### กรณี 3: Auth scope เปลี่ยน → user ต้อง re-auth
```
1. แจ้ง user ในไลน์: "ระบบต้องการ permission ใหม่ กรุณาคลิกลิงก์..."
2. URL: https://script.google.com/.../edit → Run > fetchAll → Authorize
3. ยืนยันผ่าน
```

### กรณี 4: ไม่รู้ปัญหา → กลับสู่ v4.1.0 (snapshot ตอนนี้)
```bash
# มี backup ที่:
# - Git: tag v4.1.0 (ถ้าทำ Phase 0)
# - Local: 3Doctor.backup-pre-refactor/
# - Apps Script: clasp versions → version 1

clasp redeploy <deploymentId> 1 "rollback to v4.1.0 (pre-refactor)"
```

---

## ⚠️ Quota Watch — สิ่งที่ต้อง monitor

Context7 — [Quotas guide](https://developers.google.com/apps-script/guides/services/quotas):

| Quota | Consumer limit | Current usage | Risk after refactor |
|---|---|---|---|
| Trigger runtime | 90 min/day | ~46 min/day | ✅ ปลอดภัย |
| URL Fetch calls | 20,000/day | ~228/day | ✅ ปลอดภัย |
| **Stackdriver Logging** | **50 GB/day** | < 1 MB/day | ⚠️ เพิ่มขึ้นหลัง Phase 1 — monitor |
| Drive API (temp files) | 2,500/min | ~4/min | ✅ ปลอดภัย |
| Script Properties | 500 KB total | < 1 KB | ✅ ปลอดภัย |

**Action:** หลัง Phase 1 (Logger migration) เสร็จ → เช็ค [Cloud Logging usage](https://console.cloud.google.com/logs/usage) ใน 7 วันแรก

---

## 🛡️ Safety Net (ใช้ตลอดทุก phase)

### ก่อน deploy ทุกครั้ง (definition of done)
1. ✅ `node --check` ผ่าน syntax
2. ✅ `clasp push` สำเร็จ
3. ✅ รัน `testResolveModules` ผ่าน
4. ✅ รัน `testApi` ผ่าน
5. ✅ รัน manual test A1-A6 + B6 + B7 (subset ถ้าจำเป็น)
6. ✅ `git commit` + tag version
7. ✅ ดู Stackdriver 24 ชม. → ไม่มี error ใหม่

### Rollback strategy
```bash
# กลับไป version ก่อนหน้า
git log --oneline
git checkout <previous-tag> -- src/
clasp push

# หรือถ้าละเอียดขึ้น
git revert <commit-hash>
clasp push
```

---

## 📚 Context7 References รวม

จาก 4 รอบ recheck ผ่านมา:

| Topic | URL |
|---|---|
| V8 runtime (const/let/freeze) | https://developers.google.com/apps-script/guides/v8-runtime |
| V8 migration (const strict) | https://developers.google.com/apps-script/guides/v8-runtime/migration |
| JSDoc types | https://developers.google.com/apps-script/concepts/jsdoc |
| PropertiesService | https://developers.google.com/apps-script/guides/properties |
| LockService | https://developers.google.com/apps-script/reference/lock/lock |
| Triggers | https://developers.google.com/apps-script/guides/triggers/installable |
| Cache service | https://developers.google.com/apps-script/reference/cache/cache |
| Logging guide | https://developers.google.com/apps-script/guides/logging |
| console reference | https://developers.google.com/apps-script/reference/base/console |
| Quotas | https://developers.google.com/apps-script/guides/services/quotas |
| Validate pattern | https://developers.google.com/apps-script/add-ons/editors/gsao/create-insert-resource-smart-chip |
| withFailureHandler | https://developers.google.com/apps-script/guides/html/reference/run |
| XFrameOptionsMode | https://developers.google.com/apps-script/reference/html/x-frame-options-mode |

---

## 🎯 Recommendation — เริ่มจากไหน?

### 🥇 Priority 1: **Phase 0 (Tooling)** — บังคับ ทำก่อนทุกอย่าง
เพราะ:
- ✅ ต่ำ risk สุด
- ✅ ทำให้ phase อื่น rollback ได้
- ✅ ป้องกัน data loss (pre-refactor backup)
- ❌ ถ้าข้าม → ทุก phase ถัดไป risk สูง

### 🥈 Priority 2: **Phase 1 (Logger migration)** — ทำต่อจาก Phase 0
เพราะ:
- ✅ Observability ดีขึ้นทันที → phase ถัดไป debug ง่าย
- ✅ Scope จำกัด (group ละ ~10-25 calls)
- ⚠️ **ต้องทำก่อน Phase 2** (sequential)

### 🥉 Priority 3: **Phase 2 (File split)** — ทำต่อจาก Phase 1
เพราะ:
- ✅ Maintainability ดีขึ้นมาก
- ⚠️ Risk กลาง → ต้องมี version control (Phase 0) + Logger migration (Phase 1)

### Optional: Phase 4 (Tests), Phase 5 (Hardening)
- Phase 4: ทำหลัง Phase 2 เสมอ
- Phase 5: ทำตาม priority table (5.1 + 5.2 ก่อน)

---

## 📝 Plan Change Log

| Date | Change |
|---|---|
| 2026-07-16 | Initial draft — รวม issues ที่ defer จาก 4 รอบ recheck |
| 2026-07-16 | **Recheck round 5** — เพิ่ม 22 fixes: clasp version/deploy workflow, pre-refactor backup, atomic Config unit, catch block pattern, LINE token setup, maskPII coverage, coverage metrics, dependency tree, success metrics, communication plan, rollback runbook, quota watch |

---

## 📋 Summary of Recheck Round 5 Changes

| # | Issue | Where fixed |
|---|---|---|
| C1 | Missing clasp version/deploy workflow | Phase 0 §0.9 + §0.10 + deploy workflow |
| C2 | No pre-refactor backup | Phase 0 §0.1 (backup code + sheet) |
| C3 | Config split chicken-and-egg | Phase 2 atomic unit principle + step 2.1 |
| C4 | No rollback runbook | New section "Rollback Runbook" |
| M1 | Phase 1+2 sequential vs parallel | Phase 1 + Dependency Tree |
| M2 | Catch block pattern missing | Phase 1 §"Catch block" section |
| M3 | LINE token setup missing | Phase 5 §5.1 with setLINEtoken() |
| M4 | maskPII incomplete | Phase 3 §3.3 expanded coverage |
| M5 | Coverage metric vague | Phase 4 §4.3 measurable targets |
| M6 | Phase dependency unclear | New "Dependency Tree" section |
| m1-m8 | Minor issues (dead code, metrics, etc.) | various |
| R1-R4 | Risk: auth scope, URL change, quota, Drive API | Phase 0 + Phase 2 risk tables + Quota Watch |

---

## 📝 Change Log

| Date | Change |
|---|---|
| 2026-07-16 | Initial draft — รวม issues ที่ defer จาก 4 รอบ recheck |
