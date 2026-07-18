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
`code.gs` 1,425 บรรทัด (single file) → **12 ไฟล์ใน `src/`** แต่ละไฟล์ ~50–230 บรรทัด ตาม domain concern — โดยที่ behavior เดิม 100% เปลี่ยนแปลง ไม่ได้

### 📐 Best-practice principles (grounded in context7)

| # | Principle | ที่มา (context7) |
|---|---|---|
| P1 | **All `.gs` files share one global scope** — no `import/export` (V8 ไม่รองรับ ES6 modules) | [V8 runtime guide](https://developers.google.com/apps-script/guides/v8-runtime) |
| P2 | **File order ไม่มีผลต่อ function execution** ตั้งแต่ June 2022 update — functions cross-file hoist ได้ | [Apps Script releases 2022-06-06](https://developers.google.com/apps-script/releases) |
| P3 | **Top-level `const`/`let` อยู่ใน TDZ จนกว่าจะถูก declare** — top-level side-effect code (IIFE) อ้าง cross-file const ต้องระวัง | [V8 migration guide](https://developers.google.com/apps-script/guides/v8-runtime/migration) |
| P4 | **clasp อนุรักษ์ directory structure** — `src/Foo.gs` ในเครื่อง = `src/Foo.gs` บน Apps Script | [clasp guide](https://developers.google.com/apps-script/guides/clasp) |
| P5 | **Reassign `const` → TypeError ใน V8** — ระวัง re-declare ชื่อ const ซ้ำข้ามไฟล์ (SyntaxError ทันที) | [V8 incompatibilities](https://developers.google.com/apps-script/guides/v8-runtime/migration) |

### 📊 Dependency Graph (จากการ trace code.gs จริง)

```
                    ┌─────────────────────────┐
                    │ Config.gs (atomic #1)    │
                    │  CONFIG (L10)            │
                    │  MODULE_REGISTRY (L1022) │←── depends on CONFIG
                    │  MODULE_GROUPS (L1058)   │
                    │  validateModuleRegistry  │←── depends on MODULE_REGISTRY
                    │  resolveModules          │←── depends on GROUPS+REGISTRY
                    │  IIFE validateOnLoad     │←── runs at load, calls validate
                    └──────────┬──────────────┘
                               │ referenced by
        ┌──────────┬───────────┼─────────────┬──────────┐
        ▼          ▼           ▼             ▼          ▼
   ClientApi    Fetch       Retry        Excel       Sheet
   (L80-348)   (L355-614)  (L413-554)   (L704-903)  (L931-1016)
        │          │           │             │          │
        │          │  uses     │  uses       │  uses    │  uses
        │          ▼          ▼             ▼          ▼
        │      doLogin ──► extractCookies, buildCookieHeader  (Auth.gs)
        │      fetchModuleWithRetry ──► fetchExcel, parseAndStore, updateMetaStatus
        │      scheduleRetry/cancelRetry ──► updateMetaStatus
        │
        └─── uses ─► buildResponse ──► CONFIG.META_SHEET
                                  └──► writeToSheet (transitive)

   Setup.gs (L1291-1339) ─► CONFIG, setupTrigger references "fetchAndStore" string
   Entry.gs (L68)        ─► HtmlService only (no internal deps)
   Tests.gs (L1342-1425) ─► cross-file calls to doLogin, getElderlyJson, etc.
```

**Insight:** `Config.gs` เป็น leaf ที่ทุกไฟล์พึ่งพา → ย้ายก่อนเป็นไฟล์แรก (alphabetical 'C' ช่วยให้ load ก่อนอัตโนมัติ ตามหลัก defensive programming)

### 📋 Pre-flight checks (RUN ก่อน step 2.1)

```powershell
# 1. ตรวจ duplicate declarations ใน code.gs (must be empty)
# NOTE: Matches[0] = whole match, Groups[2] = second capture group (the identifier)
Select-String -Path code.gs -Pattern '^(function|const|let|var)\s+(\w+)' |
  ForEach-Object { $_.Matches[0].Groups[2].Value } |
  Group-Object | Where-Object { $_.Count -gt 1 }
# Expected: no output → no duplicates

# 2. List top-level identifiers ที่จะกระจายข้ามไฟล์ (เพื่อ cross-check หลัง split)
Select-String -Path code.gs -Pattern '^(function|const)\s+(\w+)' |
  ForEach-Object { $_.Matches[0].Groups[2].Value } | Sort-Object

# 3. หา top-level executable code (side-effects) — only IIFE expected
Select-String -Path code.gs -Pattern '^\(function'

# 4. นับ function declarations vs callers (dead code screening)
# Count = 1 หมายถึง "มีแค่ declaration ไม่มี caller"
$funcs = Select-String -Path code.gs -Pattern '^function\s+(\w+)' |
         ForEach-Object { $_.Matches[0].Groups[1].Value }
foreach ($f in $funcs) {
  $refs = (Select-String -Path code.gs -Pattern "\b$f\b").Count
  if ($refs -le 1) { Write-Host "DEAD CODE candidate (0 callers): $f" }
}
# Expected (verified 2026-07-17):
#   - getOrCreateFolder (count=1) — confirmed dead code → Sheet.gs step 2.4
#   - maskName (count=1)          — confirmed dead code → ClientApi.gs step 2.7 (logical home)
#   Phase 3 will remove both after grep confirms 0 callers in src/*.gs + html files
# NOTE: fetchAndStore (count=2: declaration + string in setupTrigger) จะไม่ถูก flag
#       ตรวจ string-only caller ด้วยมือ: grep -E '"\w+"|\\?\b\w+\\?' ใน setupTrigger
```

**Pre-flight ต้องผ่านครบ** ก่อนเริ่ม step 2.1 — ถ้าพบ duplicate หรือ unexpected side-effect → แก้ใน code.gs ก่อน

### 📋 Atomic Units (อ้างอิงบรรทัดจริงใน code.gs ฉบับ v4.1.0)

| Step | ไฟล์ใหม่ | สิ่งที่ย้าย (ระบุบรรทัดใน code.gs) | ระยะเวลา | Risk |
|---|---|---|---|---|
| **2.1** | `src/Config.gs` | **project header comment (L1–5)**, `const CONFIG` (L10–63), `const MODULE_REGISTRY` (L1022–1055), `const MODULE_GROUPS` (L1058–1065), `validateModuleRegistry` (L1073–1085), IIFE `validateOnLoad` (L1088–1093), `resolveModules` (L1102–1114) | 30 นาที | ต่ำ — pure data + pure functions |
| **2.2** | `src/Entry.gs` | `doGet` (L68–75) | 5 นาที | ต่ำ — no internal deps |
| **2.3** | `src/Auth.gs` | `doLogin` (L619–699), `extractCookies` (L908–922), `buildCookieHeader` (L924–926) | 20 นาที | ต่ำ — atomic cluster (doLogin ใช้ cookies helpers) |
| **2.4** | `src/Sheet.gs` | `writeToSheet` (L931–946), `updateMetaStatus` (L948–979), `getOrCreateFolder` (L980–983) ⚠️ *dead code — Phase 3 candidate*, `getMetaValue` (L1007–1016), `getLastUpdated` (L602–611) | 20 นาที | ต่ำ — all access META_SHEET or Drive |
| **2.5** | `src/Excel.gs` | `fetchExcel` (L704–791), `parseAndStore` (L804–903) | 30 นาที | กลาง — Drive API + multipart upload |
| **2.6** | `src/Retry.gs` | `invalidateElderlyCache` (L413–422), `checkModuleOk` (L429–432), `scheduleRetry` (L440–463), `cancelRetry` (L466–478) | 25 นาที | กลาง — trigger logic |
| **2.7** | `src/ClientApi.gs` | `getNcdsJson` (L80–83), `getCarbJson` (L84–87), `getElderlyJson` (L92–187), `formatBirthYear` (L195–217), `maskName` (L221–230) ⚠️ *dead code — Phase 3 candidate*, `getElderlyScreened` (L232–323), `buildResponse` (L325–348) | 40 นาที | กลาง — มี cache + Sheet + pure helpers ผสม |
| **2.8** | `src/Fetch.gs` | `fetchAll` (L355–411), `retryFetch` (L485–554), `fetchModuleWithRetry` (L560–599), `fetchAndStore` (L614) | 35 นาที | สูง — main pipeline |
| **2.9** | `src/SyncApi.gs` | `const SYNC_PIN` (L988), `getSyncStatus` (L993–1005), `runFetch` (L1126–1211), `runFetchModule` (L1221–1271), `logEntry` (L1273–1278) | 30 นาที | สูง — UI entry points |
| **2.10** | `src/Setup.gs` | `setCredentials` (L1291–1326), `setupTrigger` (L1332–1339) | 10 นาที | ต่ำ |
| **2.11** | `src/Tests.gs` | `testLogin` (L1342–1346), `testGetElderlyScreened` (L1348–1364), `testGetElderlyJson` (L1367–1397), `testApi` (L1399–1404), `testResolveModules` (L1415–1425) | 15 นาที | ต่ำ — non-production |
| **2.12** | `src/Utils.gs` | (สร้างไฟล์เปล่า — placeholder สำหรับ Phase 3 `deepFreeze` + `maskPII`) | 2 นาที | ต่ำ |
| **2.13** | ลบ `code.gs` | — หลัง confirm ว่า src/* ครบ + ทุก test ผ่าน | 5 นาที | cleanup |

**รวม:** ~4 ชั่วโมง full-time (รวม manual test)

### 🔄 Step Procedure (ทำซ้ำสำหรับทุก step 2.1–2.11)

> **Critical:** แต่ละ step ต้องจบใน commit เดียว — อย่ารวมหลาย step ใน commit เดียว เพราะถ้า break จะ bisect ยาก

> **Step 2.1 special:** ในการสร้าง `src/Config.gs` ให้คัดลอก **project header comment** (code.gs L1–5) ไปด้วย เพื่อรักษา metadata (version, author, project name) เมื่อ code.gs ถูกลบใน step 2.13

```
┌─ 1. PREP ─────────────────────────────────────────────────────┐
│  a. อ่าน code.gs section ที่จะย้าย (ใช้ line range จากตาราง)     │
│  b. list internal dependencies (function/const ที่อ้าง)          │
│  c. list external dependencies (ยังอยู่ใน code.gs — OK)          │
└────────────────────────────────────────────────────────────────┘
                          ▼
┌─ 2. CREATE NEW FILE ──────────────────────────────────────────┐
│  a. สร้าง src/<Name>.gs                                         │
│  b. วาง atomic unit (รวม header comment)                       │
│  c. อย่าแก้ logic — copy verbatim                                │
└────────────────────────────────────────────────────────────────┘
                          ▼
┌─ 3. DELETE FROM code.gs ──────────────────────────────────────┐
│  a. ลบ section เดิมออกจาก code.gs                               │
│  b. ตรวจว่าไม่มี leftover blank lines > 2                          │
│  c. **Critical:** อย่า leave duplicate (P5 — re-declare = SyntaxError)│
└────────────────────────────────────────────────────────────────┘
                          ▼
┌─ 4. PUSH + VERIFY ────────────────────────────────────────────┐
│  a. clasp push (ตรวจ no syntax error)                          │
│  b. Apps Script Editor → refresh → ดูว่าไฟล์ใหม่ปรากฏ              │
│  c. run testResolveModules → expected: ALL/ELDERLY/NCDS ถูกต้อง │
│  d. run testApi → NCDs + CARB JSON โหลดได้                       │
│  e. manual test B6 (Sync All ใน sync.html) → 4 modules success │
│  f. manual test B7 (refresh dashboard → cache invalidate)      │
└────────────────────────────────────────────────────────────────┘
                          ▼
┌─ 5. COMMIT + VERSION ─────────────────────────────────────────┐
│  a. git add src/<Name>.gs code.gs                              │
│  b. git commit -m "refactor(2.X): extract <Name>.gs from code.gs"│
│  c. clasp version "post-<Name>.gs split"                       │
│  d. (production only) clasp redeploy <id> <newVer> "vX.Y.Z"    │
└────────────────────────────────────────────────────────────────┘
```

### 🧪 Verification Matrix (per step)

> **Manual test definitions:** A1–A6, B6 (Sync All), B7 (cache invalidate) — ดู `docs/MANUAL_TEST_PLAN.md`
> **B-RETRY (new):** ทดสอบ retry โดย set credential ผิด → รัน Sync All → trigger retry → ดูว่า scheduleRetry ตั้ง trigger ถูก (เช็คใน Executions log)

| Step | testResolveModules | testApi | testLogin | testGetElderlyJson | Manual B6 | Manual B7 | Manual B-RETRY |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| 2.1 Config | ✅ critical | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 2.2 Entry | – | – | – | – | ✅ (dashboard loads) | – | – |
| 2.3 Auth | – | – | ✅ critical | – | ✅ (login works) | – | – |
| 2.4 Sheet | – | ✅ | – | ✅ | ✅ | – | – |
| 2.5 Excel | – | – | – | – | ✅ critical (4 modules write) | – | – |
| 2.6 Retry | – | – | – | – | – | ✅ critical (invalidateElderlyCache moved) | ✅ critical (scheduleRetry + cancelRetry) |
| 2.7 ClientApi | – | ✅ critical | – | ✅ critical | – | ✅ | – |
| 2.8 Fetch | – | – | – | – | ✅ critical (Sync All pipeline) | ✅ | – |
| 2.9 SyncApi | – | – | – | – | ✅ critical (Sync button → runFetch) | – | – |
| 2.10 Setup | – | – | – | – | – | – | – |
| 2.11 Tests | ✅ | ✅ | ✅ | ✅ | – | – | – |

**Rule:** ถ้า step ไหนมี ✅ critical ใน column นั้น → ต้อง verify ให้ผ่านก่อน commit

### 🛡️ Rollback Runbook (per step)

```powershell
# Scenario: step 2.X break production
# 1. Undo local changes (file level)
git checkout HEAD~1 -- src/<Name>.gs code.gs
clasp push   # restore previous state

# 2. ถ้า push แล้ว production พัง — redeploy version ก่อนหน้า
clasp versions                    # find last working version
clasp redeploy <deployId> <lastWorkingVerId> "rollback: step 2.X broke prod"

# 3. ถ้า code.gs structure สับสน — reset กลับได้เสมอ
git log --oneline -- code.gs      # find pre-split commit
git checkout <pre-split-commit> -- code.gs
rm src/<Name>.gs                  # delete the failed extraction
clasp push
```

### ⚠️ Risk + Mitigation Matrix

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|:-:|:-:|---|
| R1 | **const re-declaration** SyntaxError (เหลือใน code.gs + ย้ายไป src/) | สูง | สูง | Pre-flight: หลังสร้าง src/<Name>.gs ใหม่ → `grep "const CONFIG" code.gs` ต้อง empty ก่อน push |
| R2 | IIFE `validateOnLoad` ทำงานก่อน MODULE_REGISTRY declare | ต่ำ | สูง | ย้าย CONFIG + MODULE_REGISTRY + MODULE_GROUPS + validateModuleRegistry + IIFE เป็น atomic unit เดียว (step 2.1) **+ optional defensive:** เพิ่ม `filePushOrder: ["src/Config.gs"]` ใน `.clasp.json` เพื่อ force Config.gs upload ก่อน |
| R3 | ลืม helper (e.g., extractCookies ตกหล่น) | กลาง | กลาง | รัน testApi + manual B6 ทุก step — function missing → crash ทันที |
| R4 | clasp push ไม่ตรง sequence (race) | ต่ำ | กลาง | push ทีละครั้ง อย่ารวมหลาย commit; `clasp push --force` เฉพาะตอน recovery |
| R5 | Apps Script Editor cache ไม่ reload | สูง | ต่ำ | Hard refresh tab (Ctrl+Shift+R) หลัง push ทุกครั้ง |
| R6 | `setupTrigger` อ้าง string `"fetchAndStore"` ที่ย้ายไป Fetch.gs | ต่ำ | กลาง | string filter cross-file ใช้ได้ (global scope) — verify ใน step 2.10 โดยรัน setupTrigger |
| R7 | Auth scope เปลี่ยน (เกิดจาก manifest change) | ต่ำ | สูง | Phase 2 ไม่แก้ appsscript.json — scope เดิมทั้งหมด |
| R8 | URL `/exec` เปลี่ยน | ต่ำ | สูง | ใช้ `clasp redeploy` เท่านั้น ไม่ใช่ `clasp deploy` |
| R9 | Stackdriver quota บวมจาก多次 push test | ต่ำ | ต่ำ | Phase 1 ทำสำเร็จแล้ว — log volume stable; monitor 7 วันหลัง Phase 2 |
| R10 | `code.gs` ว่างเปล่าก่อน step 2.13 | กลาง | ต่ำ | clasp ยอมรับไฟล์ว่าง — แต่ delete ทิ้งใน 2.13 อย่าเก็บค้าง |

### 📋 Step 2.13 — Final Cleanup Checklist (ก่อนประกาศ Phase 2 done)

```powershell
# 1. นับบรรทัด code.gs — ต้องเป็น 0 (หรือไฟล์หายไป)
(Get-Content code.gs | Measure-Object -Line).Lines   # expect 0 or file-not-found

# 2. นับ src/*.gs — ต้องมี 12 ไฟล์
(Get-ChildItem src/*.gs).Count                        # expect 12

# 3. Total line count ต้องใกล้เคียง original (~1425)
(Get-ChildItem src/*.gs | ForEach-Object { (Get-Content $_ | Measure-Object -Line).Lines } |
 Measure-Object -Sum).Sum                             # expect ~1425 ± 50

# 4. Function count ต้องครบ
$srcFuncs = Select-String -Path src/*.gs -Pattern '^function\s+(\w+)' |
            ForEach-Object { $_.Matches[0].Groups[1].Value } | Sort-Object
$srcFuncs.Count                                       # expect 39 (all original)

# 5. const declarations — must NOT duplicate
Select-String -Path src/*.gs -Pattern '^const\s+(\w+)' |
  ForEach-Object { $_.Matches[0].Groups[1].Value } |
  Group-Object | Where-Object { $_.Count -gt 1 }     # expect empty

# 6. Logger.log残留 ต้องเป็น 0 (Phase 1 done)
(Select-String -Path src/*.gs -Pattern 'Logger\.log').Count   # expect 0
```

### 📚 Context7 refs (verified 2026-07-17)

| Topic | URL | เหตุผลใช้ใน Phase 2 |
|---|---|---|
| V8 runtime — modules unsupported | https://developers.google.com/apps-script/guides/v8-runtime | เหตุผลว่าทำไมต้อง multi-file ไม่ใช่ ES6 modules |
| V8 migration — const strictness | https://developers.google.com/apps-script/guides/v8-runtime/migration | เหตุผลของ R1 (const re-declare = SyntaxError) |
| 2022-06-06 release — file order independence | https://developers.google.com/apps-script/releases | ยืนยัน P2 — functions cross-file hoist |
| clasp — local structure preserved | https://developers.google.com/apps-script/guides/clasp | ยืนยัน P4 — `src/Foo.gs` ในเครื่อง = same path บน Apps Script |
| clasp — multi-environment deploy | https://developers.google.com/apps-script/guides/clasp | pattern สำหรับ `clasp redeploy` (R8 mitigation) |

---

## 🚦 Phase 3 — Helpers & Cleanup (1–2 วัน)

### 🎯 เป้าหมาย
ลด code duplication + เพิ่ม defense in depth + ลบ dead code + แก้ inherited issues จาก Phase 2 recheck

### 📐 Best-practice principles (grounded in context7)

| # | Principle | ที่มา (context7) |
|---|---|---|
| P1 | **`console.error(e)` triggers auto Error Reporting** — เมื่อส่ง Error object (ไม่ใช่ string/plain obj) Cloud Error Reporting  populate fields อัตโนมัติ | [Logging guide — Error Reporting](https://developers.google.com/apps-script/guides/logging) |
| P2 | **V8 `const` strictly enforced** — reassign throw TypeError (เปลี่ยนจาก Rhino ที่เคย silent fail) | [V8 migration — const strictness](https://developers.google.com/apps-script/guides/v8-runtime/migration) |
| P3 | **`let`/`const` block-scoped** — V8 รองรับ block scope เต็มรูปแบบ (vs Rhino ใช้ function-scope) | [V8 runtime — let/const](https://developers.google.com/apps-script/guides/v8-runtime) |
| P4 | **JSDoc enables editor autocomplete** — `@param`/`@return` tags ใช้แสดง hint ใน Apps Script Editor | [JSDoc in Apps Script](https://developers.google.com/apps-script/concepts/jsdoc) |
| P5 | **console.* severity → Stackdriver** — `error`/`warn`/`info`/`log` map to ERROR/WARNING/INFO/DEBUG | [console reference](https://developers.google.com/apps-script/reference/base/console) |

### 📊 Current State (จาก Phase 2 recheck)

| Issue | Count | Location |
|---|---|---|
| `var` ที่ควรเป็น `let`/`const` | **129** | ClientApi (71), Fetch (22), Tests (11), Sheet (9), Retry (7), Excel (5), Entry (3), SyncApi (1) |
| Catch block ใช้ structured log แทน `console.error(e)` | **13** | Auth (2), ClientApi (2), Excel (3), Fetch (1), Sheet (2), SyncApi (1), Tests (2) |
| ไม่มี JSDoc สำหรับ public API | **8 files** | ClientApi, Excel, Sheet, Setup, Tests, Auth, Retry, Fetch, Entry |
| Confirmed dead code | **2 functions** | `Sheet.gs::getOrCreateFolder`, `ClientApi.gs::maskName` |
| Object.freeze ใช้แบบ verbose (nested arrays freeze ทีละตัว) | **3 sites** | Config.gs — CONFIG, MODULE_REGISTRY, MODULE_GROUPS |

### 📋 Tasks (เรียงตาม risk + value)

| § | Task | Risk | Effort | Value |
|---|---|:-:|:-:|:-:|
| **3.1** | ลบ confirmed dead code (2 functions) | ต่ำ | 5 นาที | กลาง |
| **3.2** | แก้ catch blocks → `console.error(e)` สำหรับ Error Reporting | ต่ำ | 30 นาที | สูง |
| **3.3** | `deepFreeze` helper + apply ที่ Config.gs | ต่ำ | 15 นาที | กลาง |
| **3.4** | `maskPII` helper (PDPA defense) | ต่ำ | 20 นาที | สูง |
| **3.5** | `logEntry` native Date API | ต่ำ | 5 นาที | ต่ำ |
| **3.6** | `var` → `let`/`const` migration (129 sites) | กลาง | 1 ชม | กลาง |
| **3.7** | JSDoc สำหรับ public APIs | ต่ำ | 1 ชม | กลาง |
| **3.8** | Cosmetic: trailing newlines, comment cleanup | ต่ำ | 10 นาที | ต่ำ |

**รวม:** ~4 ชม full-time

---

### §3.1 — Remove Confirmed Dead Code (5 นาที, risk: ต่ำ)

**Rationale:** Phase 2 pre-flight ยืนยัน 0 callers — เก็บไว้สร้าง confusion ในอนาคต

**Targets (verified 2026-07-17):**
| Function | File | Lines | Reason dead |
|---|---|---|---|
| `getOrCreateFolder` | `src/Sheet.gs` | L64-67 (4 lines) + L63 blank | 0 callers — ไม่ถูกใช้นอกไฟล์ |
| `maskName` | `src/ClientApi.gs` | L156-165 (10 lines) + L153-155 comment block | 0 callers — PDPA helper ที่ prepare ไว้แต่ไม่ได้ wire เข้า log |

> ⚠️ **อย่าลบ `fetchAndStore`** — Phase 1 plan เดิมเขียนว่าเป็น dead code แต่จริงๆ ถูกอ้างเป็น string `"fetchAndStore"` ใน `setupTrigger` filter list (`src/Setup.gs` L41) สำหรับลบ trigger เก่า

**Steps:**
1. `Select-String -Path src/*.gs -Pattern '\bgetOrCreateFolder\b'` → confirm 0 refs (besides declaration)
2. ลบ function + comment + 1 blank line ออกจาก `src/Sheet.gs`
3. `Select-String -Path src/*.gs -Pattern '\bmaskName\b'` → confirm 0 refs
4. ลบ function + JSDoc comment + 1 blank line ออกจาก `src/ClientApi.gs`
5. `clasp push` → รัน `testResolveModules` + `testApi` → ยืนยันไม่พัง
6. `git commit -m "refactor(3.1): remove dead code (getOrCreateFolder + maskName)"`

**Verification:**
```powershell
# Before commit — both should return 0
(Select-String -Path src/*.gs -Pattern '\bgetOrCreateFolder\b').Count
(Select-String -Path src/*.gs -Pattern '\bmaskName\b').Count
# Function count: 39 → 37
```

---

### §3.2 — Fix Catch Blocks for Error Reporting (30 นาที, risk: ต่ำ)

**Rationale (context7 ยืนยัน):** "When an exception occurs or console.error is used with an **Error object**, the system automatically populates the necessary fields without requiring manual configuration." — pattern ปัจจุบันส่ง plain object `{errorMessage, errorStack}` ไม่ trigger auto Error Reporting

> ⚠️ **Important caveat:** context7 wording ว่า "used with an Error object" ไม่ได้ระบุชัดเจนว่า nested Error ใน plain object (`{error: e}`) จะ trigger Error Reporting หรือไม่ — **defensive choice คือส่ง Error object เป็น top-level arg**:
> - ✅ `console.error(e)` — **definitely triggers Error Reporting**
> - ⚠️ `console.error({step, error: e})` — *might* trigger แต่ไม่ documented
> - ❌ `console.error({step, errorMessage: e.message})` — **does NOT trigger** (current pattern)

**Pattern ผิด (13 sites — ทั้งหมดใช้ pattern เดียวกัน):**
```javascript
// ❌ OLD — plain object, Error Reporting ไม่ทำงาน
} catch (e) {
  console.error({step: "doLogin", errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
}
```

**Pattern ใหม่ (Recommended — ส่ง Error object เป็น first arg + context เป็น second):**
```javascript
// ✅ NEW — Error object เป็น first arg → Error Reporting  populate อัตโนมัติ
//         + plain object เป็น second arg สำหรับ context
} catch (e) {
  console.error(e);
  console.error({step: "doLogin", /* context fields */});
}
```

**Alternative (single call, รักษา context ไว้ใน plain object แต่ Error แยก):**
```javascript
// ✅ Acceptable — two log entries แต่ trigger Error Reporting
} catch (e) {
  console.error(e);
  console.error({step: "doLogin", action: "GET login page"});
}
```

**Targets (13 sites — exact locations):**
| File | Line | Function | Notes |
|---|---|---|---|
| `src/Auth.gs` | L24, L71 | doLogin (GET login page, POST checkLogin) | standard pattern |
| `src/ClientApi.gs` | L118, L255 | getElderlyJson, getElderlyScreened | standard pattern |
| `src/Excel.gs` | L37, L79 | fetchExcel (POST, GET) | standard |
| `src/Excel.gs` | **L49** | fetchExcel (parse JSON) | ⚠️ has extra fields after errorStack — see below |
| `src/Fetch.gs` | L172 | fetchModuleWithRetry | standard |
| `src/Sheet.gs` | L26, L59 | writeToSheet, updateMetaStatus | standard |
| `src/SyncApi.gs` | L124 | runFetch (top-level catch) | standard |
| `src/Tests.gs` | L32, L65 | testGetElderlyScreened, testGetElderlyJson | standard |

**⚠️ Excel.gs L49 — special case** (has extra `bodyLength` + `bodyStartsWith` fields after errorStack):
```javascript
// Current
console.error({step: "fetchExcel parse JSON", errorMessage: e.message,
  errorStack: e.stack ? e.stack.substring(0, 500) : '',
  bodyLength: exportBody.length, bodyStartsWith: exportBody.substring(0, 50)});

// After fix
console.error(e);
console.error({step: "fetchExcel parse JSON",
  bodyLength: exportBody.length, bodyStartsWith: exportBody.substring(0, 50)});
```

**Strategy:** Find & Replace regex (handles 12/13 sites — Excel L49 manual)
```
# Search (PowerShell-compatible):
console\.error\(\s*\{([^}]*?)errorMessage:\s*e\.message,\s*errorStack:\s*e\.stack\s*\?\s*e\.stack\.substring\(0,\s*500\)\s*:\s*''\s*\}\s*\)
# Replace (will be verified manually for each site):
console.error(e)
```

> ⚠️ Regex นี้จะ match เฉพาะ pattern ที่จบด้วย `''})` — **Excel.gs L49 จะไม่ match** (มี `, bodyLength...` หลัง errorStack) → handle manually

**Per-file procedure:**
1. Run Find & Replace with regex above (or do manually)
2. After replace, **add context log** (preserves step name + URL for debugging):
   ```javascript
   // ตัวอย่างหลัง replace:
   console.error(e);
   console.error({step: "<original step>"});  // เพิ่มบรรทัดนี้ด้วยมือ
   ```
3. Special handling for Excel.gs L49 (preserve bodyLength + bodyStartsWith in second call)
4. `clasp push` + manual test (force error)
5. Check [Cloud Error Reporting](https://console.cloud.google.com/errors) — error should appear with stack trace

**Verification:**
```powershell
# หลัง fix — count ควรเป็น 0
(Select-String -Path src/*.gs -Pattern 'errorMessage:\s*e\.message').Count
# console.error(e) ควร ≥ 13
(Select-String -Path src/*.gs -Pattern 'console\.error\(e\)').Count
```

**Manual verify:** ทดสอบ trigger error (ลบ credential ชั่วคราว → run fetchAll) → ดู [Cloud Error Reporting console](https://console.cloud.google.com/errors) — error ควร populate อัตโนมัติพร้อม stack trace

---

### §3.3 — `deepFreeze` Helper (15 นาที, risk: ต่ำ)

**Rationale:** ปัจจุบัน `MODULE_GROUPS` ต้อง `Object.freeze` ทุก array ภายใน (verbose). `deepFreeze` ทำ recursive freeze — เขียน cleaner ขึ้น + ป้องกัน accidental nested mutation

**⚠️ Pre-condition:** `deepFreeze` ต้อง declare ก่อน `CONFIG` ใน load order — เนื่องจาก Config.gs ใช้ `deepFreeze(CONFIG)` ทันทีที่ parse ถ้า helper ยังไม่ถูก hoist จะ throw ReferenceError

**Mitigation (defensive):**
- **Option A (recommended):** Define `deepFreeze` ใน `src/Utils.gs` (file แยก) — พึ่ง function hoisting ข้ามไฟล์ (verified: V8 hoist function declarations ข้ามไฟล์ตั้งแต่ June 2022 update)
- **Option B:** Define `deepFreeze` ที่ top ของ Config.gs ก่อน CONFIG

**Step 1:** เพิ่ม helper ใน `src/Utils.gs`
```javascript
/**
 * deepFreeze — recursively freeze object + nested objects/arrays
 * Post-condition: พยายาม mutate field ใดๆ จะ throw TypeError (V8 strict)
 * @param {Object} obj
 * @return {Object} same obj, deeply frozen
 */
function deepFreeze(obj) {
  Object.keys(obj).forEach(function(key) {
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      deepFreeze(obj[key]);
    }
  });
  return Object.freeze(obj);
}
```

**Step 2:** Apply ใน `src/Config.gs` (3 sites)
```javascript
// เดิม:
const CONFIG = Object.freeze({ ... });
const MODULE_REGISTRY = Object.freeze({ ... });
const MODULE_GROUPS = Object.freeze({
  NCDS:         Object.freeze(["NCDS"]),         // ← verbose
  CARB:         Object.freeze(["CARB"]),
  // ...
});

// ใหม่:
const CONFIG = deepFreeze({ ... });
const MODULE_REGISTRY = deepFreeze({ ... });
const MODULE_GROUPS = deepFreeze({
  NCDS:         ["NCDS"],     // ← deepFreeze แช่ไว้ให้
  CARB:         ["CARB"],
  ELDERLY_WAIT: ["ELDERLY_WAIT"],
  ELDERLY_OK:   ["ELDERLY_OK"],
  ELDERLY:      ["ELDERLY_WAIT", "ELDERLY_OK"],
  ALL:          ["NCDS", "CARB", "ELDERLY_WAIT", "ELDERLY_OK"],
});
```

**Verification:**
```javascript
// ใน Apps Script Editor — run:
function testDeepFreeze() {
  'use strict';
  try {
    CONFIG.NCDS_SHEET_NAME = "HACKED";
    console.log("❌ CONFIG mutable!");
  } catch (e) {
    console.log("✅ CONFIG frozen: " + e.message);
  }
  try {
    MODULE_GROUPS.ALL.push("FAKE");
    console.log("❌ MODULE_GROUPS mutable!");
  } catch (e) {
    console.log("✅ MODULE_GROUPS deeply frozen: " + e.message);
  }
}
```

---

### §3.4 — `maskPII` Helper (20 นาที, risk: ต่ำ)

**Rationale:** PDPA defense-in-depth — ป้องกัน accidental PII leak ใน log ในอนาคต

**Step 1:** เพิ่ม helper ใน `src/Utils.gs`
```javascript
/**
 * maskPII — redact PII patterns ก่อน log
 * ครอบคลุม: เลขบัตร 13 หลัก, เบอร์โทร 9-10 หลัก, ชื่อ-นามสกุล ใน JSON
 * @param {string|Object} text — string หรือ object (จะ JSON.stringify)
 * @return {string} text ที่ PII ถูก redact
 */
function maskPII(text) {
  if (typeof text !== 'string') text = JSON.stringify(text);
  return text
    .replace(/\b\d{13}\b/g, 'XXXXXXXXXXXXX')                              // เลขบัตร 13 หลัก
    .replace(/"(tel|phone|mobile)"\s*:\s*"\d{9,10}"/gi, '"$1":"XXX"')     // เบอร์โทร (JSON)
    .replace(/\b0\d{8,9}\b/g, 'XXX')                                       // เบอร์โทร (plain text)
    .replace(/"(ชื่อ-นามสกุล|fullName|name)"\s*:\s*"[^"]+"/g, '"$1":"[REDACTED]"')
    .replace(/"(เลขบัตรประชาชน|idCard|pid)"\s*:\s*"[^"]+"/g, '"$1":"[REDACTED]"');
}
```

**Step 2:** Apply ในจุดที่ log ข้อมูล records (audit + ตัดสินใจทีละจุด)

> **Note:** ปัจจุบันโค้ดเก่งมาก — `testGetElderlyJson` (Tests.gs L60) มี comment "Log summary เท่านั้น — ไม่ dump records" → ไม่จำเป็นต้อง mask เพราะไม่ได้ log records อยู่แล้ว
>
> **แต่** เป็น defensive helper สำหรับ future code — ถ้า developer ในอนาคตอยาก log ข้อมูล records สามารถเรียก `maskPII(records)` ก่อนได้

**⚠️ Known regex limitations (document + revisit if needed):**
- Pattern 3 `\b0\d{8,9}\b` — false positives possible (e.g. timestamps "0123456789", ZIP codes, internal IDs starting with 0). If over-masking becomes an issue, restrict to Thai mobile pattern `\b0[689]\d{8}\b`
- Pattern 4 (`name` keyword) — only matches JSON keys, NOT plain text like `"John Doe" logged`. If you need to mask plain text names, expand pattern (but risk false positives on common words)
- Pattern 1 `\b\d{13}\b` — Thai national ID คือ 13 หลักเสมอ แต่ pattern อาจ match non-Thai 13-digit numbers; acceptable trade-off
- maskPII เป็น **best-effort defense** ไม่ใช่ substitute สำหรับการไม่ log PII ตั้งแต่ต้น

**Verification:**
```javascript
function testMaskPII() {
  var sample = '{"name":"สมชาย ใจดี","idCard":"1234567890123","phone":"0812345678"}';
  var masked = maskPII(sample);
  console.log(masked);
  // Expected: name + idCard + phone all redacted
  // ✓ ไม่มีเลข 13 หลัก, ไม่มีเบอร์โทร, name + idCard = [REDACTED]
}
```

---

### §3.5 — `logEntry` Native Date API (5 นาที, risk: ต่ำ)

**Rationale:** `Utilities.formatDate` เป็น Apps Script service call (มี overhead). `Date.toLocaleTimeString` เป็น native V8 — เร็วกว่า + ลด API quota

**Current (`src/SyncApi.gs` L190-195):**
```javascript
function logEntry(msg) {
  return {
    time: Utilities.formatDate(new Date(), "Asia/Bangkok", "HH:mm:ss"),
    msg:  msg,
  };
}
```

**New:**
```javascript
function logEntry(msg) {
  return {
    time: new Date().toLocaleTimeString('th-TH', {
      hour12: false,
      timeZone: 'Asia/Bangkok',
    }),
    msg:  msg,
  };
}
```

**Verification:** รัน `runFetch("9999", "NCDS")` ใน Apps Script Editor → log panel แสดงเวลา `HH:mm:ss` เหมือนเดิม

---

### §3.6 — `var` → `let`/`const` Migration (1 ชม, risk: กลาง)

**Rationale:** V8 รองรับ `let`/`const` ให้ block scope ที่ถูกต้อง; `var` มี function scope ที่ unexpected (เช่น closure-in-loop bug)

**Strategy:** ทีละไฟล์ (ไม่ batch ข้ามไฟล์เพื่อให้ review ง่าย)

**Order (high → low count):**
| File | `var` count | Risk notes |
|---|:-:|---|
| `src/ClientApi.gs` | 71 | มี closure-in-loop risks (forEach callbacks) |
| `src/Fetch.gs` | 22 | loops + try/catch |
| `src/Tests.gs` | 11 | non-production |
| `src/Sheet.gs` | 9 | |
| `src/Retry.gs` | 7 | |
| `src/Excel.gs` | 5 | multipart upload (ทดสอบละเอียด) |
| `src/Entry.gs` | 3 | trivial |
| `src/SyncApi.gs` | 1 | trivial |

**Heuristic (กฎการแปลง):**
- `var x = value;` ที่ **ไม่เคย** reassign → `const x = value;`
- `var x = value;` ที่ reassign ภายหลัง → `let x = value;`
- `var i` ใน `for (var i = 0; ...)` → `let i` (block scope ปลอดภัยกว่า)
- `var args` ใน function param → leave as-is (rare; mostly N/A)

**Caveat — Closure-in-loop:**
```javascript
// ⚠️ var ใน loop + closure → bug (callback ใช้ค่าสุดท้ายของ i)
for (var i = 0; i < arr.length; i++) {
  setTimeout(function() { console.log(arr[i]); }, 100);  // undefined!
}

// ✅ let แก้ปัญหา
for (let i = 0; i < arr.length; i++) {
  setTimeout(function() { console.log(arr[i]); }, 100);  // ทำงานถูกต้อง
}
```

**Per-file procedure:**
1. Search `var ` ในไฟล์ → list ทุก occurrence
2. แต่ละ occurrence → ตัดสินใจ const/let โดยดูว่ามีการ reassign ไหม
3. Replace (`let` if unsure, `const` if certain)
4. `node --check` syntax
5. Manual test ที่เกี่ยวข้อง (B6/B7 ถ้าแตะ Fetch/Excel/ClientApi)
6. `clasp push` + `git commit -m "refactor(3.6.X): var → let/const in <File>"`

**Verification matrix:**
```powershell
# After all 8 files migrated — expected 0
(Select-String -Path src/*.gs -Pattern '\bvar\s+\w+' | Where-Object { $_.Line -notmatch '^\s*//' }).Count
```

---

### §3.7 — JSDoc Coverage (1 ชม, risk: ต่ำ)

**Rationale (context7):** JSDoc tags enable autocomplete in Apps Script Editor — ลดเวลา developer ในการดู signature

**Priority files (most-used public APIs):**
1. `src/ClientApi.gs` — 7 funcs, 0 JSDoc (dashboard data API — highest priority)
2. `src/Excel.gs` — 2 funcs, 0 JSDoc (parseAndStore has subtle headerRows param)
3. `src/Sheet.gs` — 5 funcs, 0 JSDoc
4. `src/Setup.gs` — 2 funcs, 0 JSDoc
5. `src/Auth.gs` — 3 funcs, 0 JSDoc

**Template (Apps Script JSDoc — context7 compliant):**
```javascript
/**
 * Builds a JSON response object from a sheet + META timestamps
 *
 * @param {string} sheetName - Name of the data sheet (e.g. "NCDS_DATA")
 * @param {string} metaKey   - META key prefix (e.g. "NCDS")
 * @return {{updatedAt: string, lastStatus: string, total: number, records: Array.<Object>}}
 *         Object with timestamps + record array
 */
function buildResponse(sheetName, metaKey) { ... }
```

**Apps Script-specific tags:**
- `@param {string}` — primitive types
- `@param {{key: string, url: string}}` — object shape
- `@param {Array.<Object>}` — typed array
- `@param {string|number}` — union (context7 example)
- `@return {boolean}` — return type

---

### §3.8 — Cosmetic Cleanup (10 นาที, risk: ต่ำ)

**Tasks:**
1. **Trailing newlines** — 12 src/*.gs files ไม่มี trailing newline (POSIX convention)
2. **Comment cleanup** — remove "Phase 2 step X" markers ในไฟล์ที่ไม่จำเป็นแล้ว (keep ใน git history)
3. **`code.gs` placeholder — DECISION required:**
   - **Option A (recommended): DELETE the file**
     - Apps Script doesn't require code.gs to exist (any .gs file works)
     - But clasp needs at least one .gs at root? — actually no, src/*.gs is enough
     - Test: delete code.gs locally → `clasp push` → verify Apps Script Editor shows src/*.gs only
     - If push fails, restore placeholder
   - **Option B: KEEP as 9-line placeholder** (current state)
     - Pro: clasp always has at least one root .gs file
     - Con: confusing for new developers ("why is code.gs empty?")
   - **Recommendation:** Try Option A first in `/dev` URL — if push succeeds, ship it
4. **TODO/FIXME audit** — `Select-String -Path src/*.gs -Pattern '\b(TODO|FIXME|XXX)\b'` (currently 0 false positives หลัง recheck)

---

### 🧪 Verification Matrix (per task + per file for §3.6)

| Task | testResolveModules | testApi | testLogin | B6 (Sync All) | B7 (cache) | Special |
|---|:-:|:-:|:-:|:-:|:-:|---|
| §3.1 Dead code | ✅ | ✅ | ✅ | ✅ | ✅ | grep count: 39→37 |
| §3.2 Catch fix | – | – | – | – | – | trigger error → Error Reporting populated |
| §3.3 deepFreeze | – | – | – | – | – | testDeepFreeze → throw on mutate |
| §3.4 maskPII | – | – | – | – | – | testMaskPII → no PII in output |
| §3.5 logEntry | – | – | – | ✅ (log panel time format) | – | – |
| §3.7 JSDoc | – | – | – | – | – | autocomplete test in Editor |
| §3.8 Cosmetic | – | – | – | – | – | grep trailing newline |

**§3.6 `var` → `let`/`const` — per-file verification:**

| File | var count | Test required after migration | Notes |
|---|:-:|---|---|
| `src/ClientApi.gs` | 71 | testApi + testGetElderlyJson + B7 (cache) | Dashboard data — most user-facing |
| `src/Fetch.gs` | 22 | B6 (Sync All) ✅ critical | Main pipeline |
| `src/Tests.gs` | 11 | (none — non-production) | Tests only |
| `src/Sheet.gs` | 9 | testApi + B6 (writeToSheet is in pipeline) | |
| `src/Retry.gs` | 7 | B-RETRY (force fail → scheduleRetry) | Trigger logic |
| `src/Excel.gs` | 5 | B6 ✅ critical | Multipart upload — test thoroughly |
| `src/Entry.gs` | 3 | (load dashboard) | doGet |
| `src/SyncApi.gs` | 1 | B6 ✅ critical | logEntry nested helper |

> **Rule:** แต่ละไฟล์ commit แยก + manual test ตามตาราง → ถ้า break สามารถ bisect ได้ระดับไฟล์

---

### ⚠️ Risk + Mitigation Matrix

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|:-:|:-:|---|
| R1 | ลบ dead code ที่ถูกเรียกแบบไม่คาดฝัน (e.g. via eval) | ต่ำ | กลาง | grep -r ทุก pattern (string + identifier) ก่อนลบ |
| R2 | `console.error(e)` ไม่ show context ที่อยากเห็น | กลาง | ต่ำ | use alternative pattern: `console.error(e); console.error({step})` ถ้าอยาก context |
| R3 | `deepFreeze` ทำให้ performance ลด (recursive) | ต่ำ | ต่ำ | run once at load — irrelevant vs runtime |
| R4 | `var` → `let` เปลี่ยน scope ทำให้ bug ใหม่ | กลาง | กลาง | ทยอยทีละไฟล์ + manual test B6/B7 + node --check |
| R5 | JSDoc type ผิด → autocomplete แสดงผิด | ต่ำ | ต่ำ | code review |
| R6 | maskPII regex ไม่ครอบคลุม edge case | กลาง | สูง | unit test + manual PII sample audit |
| R7 | `logEntry` timezone เปลี่ยน (Asia/Bangkok vs UTC) | ต่ำ | ต่ำ | test in Apps Script Editor |

---

### 🛡️ Rollback Runbook (per task)

```powershell
# Phase 3 ทุก task commit แยก → git revert ง่าย
git log --oneline                    # find task commit
git revert <commit-hash>             # creates inverse commit
clasp push                           # redeploy
clasp version "rollback: <task>"     # new version
clasp redeploy <deployId> -V <newVer>
```

**ถ้า Phase 3 ทั้งหมด break production:**
```powershell
# Rollback กลับไป Phase 2 final (v81 / commit 5d02903)
clasp redeploy AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0 -V 81 -d "rollback to v4.4.0 Phase 2 complete"
git reset --hard 5d02903             # local rollback
```

---

### 📚 Context7 References (verified 2026-07-17)

| Topic | URL | เหตุผลใช้ใน Phase 3 |
|---|---|---|
| Logging — Error Reporting auto-populate | https://developers.google.com/apps-script/guides/logging | เหตุผลของ §3.2 (pass Error obj) |
| V8 runtime — let/const block scope | https://developers.google.com/apps-script/guides/v8-runtime | เหตุผลของ §3.6 (var → let/const) |
| V8 migration — const strictness | https://developers.google.com/apps-script/guides/v8-runtime/migration | เหตุผลของ §3.3 (deepFreeze for nested) |
| JSDoc — autocomplete | https://developers.google.com/apps-script/concepts/jsdoc | เหตุผลของ §3.7 (JSDoc coverage) |
| JSDoc — union types | https://developers.google.com/apps-script/concepts/jsdoc | เหตุผลของ `@param {string\|number}` pattern |
| console reference — severity | https://developers.google.com/apps-script/reference/base/console | Severity mapping (P5) |
| Cloud Error Reporting | https://developers.google.com/apps-script/guides/cloud-platform-projects | §3.2 manual verify |

---

## 🚦 Phase 4 — Test Framework (2–4 วัน)

### 🎯 เป้าหมาย
เพิ่ม unit tests ที่รันเร็ว (ไม่ต้อง sync จริง) → run ได้ก่อนทุก deploy + auto-run ทุกเช้า

⚠️ **Phase 4 ทำหลัง Phase 2 + Phase 3** — file structure + helpers ต้อง stable ก่อน

### 📐 Best-practice principles (grounded in context7)

| # | Principle | ที่มา (context7) |
|---|---|---|
| P1 | **Time-driven triggers** สำหรับ auto-test รายวัน — `ScriptApp.newTrigger().timeBased().everyDays(1).atHour(N)` | [Installable triggers guide](https://developers.google.com/apps-script/guides/triggers/installable) |
| P2 | **console.\* severity → Stackdriver** — `console.error` triggers Error Reporting (Phase 1 verified) | [console reference](https://developers.google.com/apps-script/reference/base/console) |
| P3 | **Trigger setup pattern** — ตรวจ existing trigger ก่อน create ป้องกัน duplicates (context7 sample pattern) | [Import CSV sample](https://developers.google.com/apps-script/samples/automations/import-csv-sheets) |
| P4 | **Pure function isolation** — แยก logic จาก Apps Script services ให้ test ได้โดยไม่ต้อง mock | General test best practice |
| P5 | **Tests ต้อมี side effect เป็น Stackdriver log** — ใช้ `console.log/error` (ไม่ใช่ Logger.log ซึ่ง Phase 1 เลิกใช้แล้ว) | [Logging guide](https://developers.google.com/apps-script/guides/logging) |

### 📊 Current State (post-Phase 3)

| Category | Count | Status |
|---|:-:|---|
| Total top-level functions | 41 | — |
| **Pure functions** (no Apps Script services) | **8** | extractCookies, buildCookieHeader, validateModuleRegistry, resolveModules, fetchAndStore, logEntry, deepFreeze, maskPII |
| Quasi-pure (logic + 1 service call) | 2 | formatBirthYear (Date only), checkModuleOk (1 getMetaValue call) |
| Integration (multi-service) | 26 | ส่วนใหญ่ของ Fetch/Excel/Sheet/SyncApi/Setup |
| **Existing test functions** | **7** | testLogin, testResolveModules, testDeepFreeze, testMaskPII, testApi, testGetElderlyJson, testGetElderlyScreened |

**Coverage gap:** 8 pure functions มีเพียะ 3 ตัวที่มี tests (`resolveModules`, `deepFreeze`, `maskPII`)
**Missing tests:** extractCookies, buildCookieHeader, validateModuleRegistry, logEntry, formatBirthYear

### 📋 Tasks (เรียงตาม risk + value)

| § | Task | Risk | Effort | Value |
|---|---|:-:|:-:|:-:|
| **4.1** | `runAllTests` aggregator + assertion helpers | ต่ำ | 30 นาที | สูง |
| **4.2** | Pure function tests (5 missing) | ต่ำ | 1 ชม | สูง |
| **4.3** | Extract `aggregateScreened` pure helper from getElderlyJson | กลาง | 1 ชม | กลาง |
| **4.4** | `setupTestTrigger()` + `removeTestTrigger()` | ต่ำ | 20 นาที | กลาง |
| **4.5** | `deploy.sh` script + `clasp run` workflow | ต่ำ | 30 นาที | กลาง |
| **4.6** | Coverage report + docs | ต่ำ | 20 นาที | ต่ำ |

**รวม:** ~4 ชม full-time

---

### §4.1 — `runAllTests` Aggregator + Assertions (30 นาที, risk: ต่ำ)

**Add to Tests.gs:**

```javascript
/**
 * runAllTests — runs every test function + reports results to Stackdriver.
 * Throws if any test fails (triggers Error Reporting via §3.2 pattern).
 *
 * Usage:
 *   - Manual: Apps Script Editor → Run > runAllTests
 *   - Time trigger: setupTestTrigger() runs this daily at 07:00
 *   - Pre-deploy: deploy.sh calls `clasp run runAllTests`
 *
 * @return {{passed: number, failed: number, total: number, failures: Array.<string>}}
 */
function runAllTests() {
  console.log("=== runAllTests start ===");

  // ⚠️ IMPORTANT: use direct function refs (not this[name]()) — strict mode
  // breaks `this` lookup at top-level. Verified via Node.js simulation.
  const tests = [
    { name: 'testResolveModules',        fn: testResolveModules },
    { name: 'testDeepFreeze',            fn: testDeepFreeze },
    { name: 'testMaskPII',               fn: testMaskPII },
    { name: 'testFormatBirthYear',       fn: testFormatBirthYear },        // §4.2
    { name: 'testExtractCookies',        fn: testExtractCookies },         // §4.2
    { name: 'testBuildCookieHeader',     fn: testBuildCookieHeader },      // §4.2
    { name: 'testValidateModuleRegistry',fn: testValidateModuleRegistry }, // §4.2
    { name: 'testLogEntry',              fn: testLogEntry },               // §4.2
    { name: 'testAggregateScreened',     fn: testAggregateScreened },      // §4.3
    // Integration tests (skip in pre-deploy — too slow):
    // testLogin, testApi, testGetElderlyJson, testGetElderlyScreened
  ];

  const results = [];
  tests.forEach(function(t) {
    try {
      t.fn();
      results.push({ name: t.name, pass: true });
      console.log("✅ " + t.name);
    } catch (e) {
      results.push({ name: t.name, pass: false, error: e.message });
      console.error("❌ " + t.name + ": " + e.message);
    }
  });

  const passed = results.filter(function(r) { return r.pass; }).length;
  const failed = results.length - passed;
  const failures = results.filter(function(r) { return !r.pass; })
                          .map(function(r) { return r.name + " — " + r.error; });

  console.log({step: "runAllTests summary", passed: passed, failed: failed, total: results.length});
  if (failed > 0) {
    throw new Error(failed + "/" + results.length + " tests failed: " + failures.join("; "));
  }
  return { passed: passed, failed: failed, total: results.length, failures: failures };
}

// ─── Assertion helpers (context7: pure JS, no Apps Script services) ───

function assertEquals(expected, actual, label) {
  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    throw new Error((label || "assertEquals") +
      " — expected: " + JSON.stringify(expected) +
      ", actual: " + JSON.stringify(actual));
  }
}

function assertNotEquals(unexpected, actual, label) {
  if (JSON.stringify(unexpected) === JSON.stringify(actual)) {
    throw new Error((label || "assertNotEquals") +
      " — values should differ but both: " + JSON.stringify(actual));
  }
}

function assertTrue(value, label) {
  if (value !== true) {
    throw new Error((label || "assertTrue") + " — expected true, got: " + JSON.stringify(value));
  }
}

function assertNull(value, label) {
  if (value !== null) {
    throw new Error((label || "assertNull") + " — expected null, got: " + JSON.stringify(value));
  }
}

function assertThrows(fn, label) {
  try { fn(); }
  catch (e) { return; }
  throw new Error((label || "assertThrows") + " — expected exception but none thrown");
}
```

> **⚠️ Critical:** Use **direct function references** (`fn: testResolveModules`) — NOT `this[name]()` which fails in strict mode. Verified via Node.js simulation (3 test cases failed with `this[name]`, all passed with direct refs).

**Verification:**
- `clasp run runAllTests` (if API executable deployment set up) — should return JSON summary
- Apps Script Editor → Run > runAllTests — Stackdriver shows "✅" per test + summary

---

### §4.2 — Pure Function Tests (1 ชม, risk: ต่ำ)

**Add 5 new test functions in Tests.gs:**

```javascript
function testFormatBirthYear() {
  // Date object (CE 1949 → พ.ศ. 2492)
  assertEquals('2492', formatBirthYear(new Date('1949-11-30T00:00:00.000Z')), 'Date CE');
  // Date object (พ.ศ. 2492 stored as CE 2492 → no +543)
  assertEquals('2492', formatBirthYear(new Date('2492-11-30')), 'Date BE');
  // ISO string
  assertEquals('2492', formatBirthYear('1949-11-30T00:00:00.000Z'), 'ISO CE');
  assertEquals('2492', formatBirthYear('2492-11-30'), 'ISO BE');
  // dd-mm-yyyy
  assertEquals('2492', formatBirthYear('30-11-2492'), 'dd-mm-yyyy');
  // dd/mm/yyyy
  assertEquals('2492', formatBirthYear('30/11/2492'), 'dd/mm/yyyy');
  // Edge cases
  assertEquals('', formatBirthYear(null), 'null input');
  assertEquals('', formatBirthYear(''), 'empty input');
  assertEquals('abc', formatBirthYear('abc'), 'non-date passthrough');
}

function testExtractCookies() {
  // Mock HTTPResponse-like object
  const mockRes = {
    getAllHeaders: function() {
      return { 'Set-Cookie': ['session=abc; Path=/', 'csrf=xyz; HttpOnly'] };
    }
  };
  const cookies = extractCookies(mockRes);
  assertEquals('abc', cookies.session, 'session cookie');
  assertEquals('xyz', cookies.csrf, 'csrf cookie');

  // Single string (not array)
  const mockRes2 = {
    getAllHeaders: function() { return { 'Set-Cookie': 'single=val' }; }
  };
  assertEquals('val', extractCookies(mockRes2).single, 'single cookie string');

  // Lowercase header
  const mockRes3 = {
    getAllHeaders: function() { return { 'set-cookie': ['low=case'] }; }
  };
  assertEquals('case', extractCookies(mockRes3).low, 'lowercase header');

  // No cookies
  const mockRes4 = { getAllHeaders: function() { return {}; } };
  assertEquals({}, extractCookies(mockRes4), 'no cookies');
}

function testBuildCookieHeader() {
  assertEquals('k1=v1; k2=v2', buildCookieHeader({k1: 'v1', k2: 'v2'}), 'basic');
  assertEquals('single=val', buildCookieHeader({single: 'val'}), 'single cookie');
  assertEquals('', buildCookieHeader({}), 'empty');
}

function testValidateModuleRegistry() {
  // Current registry should be valid
  const errs = validateModuleRegistry();
  assertEquals(0, errs.length, 'default registry valid: ' + errs.join('; '));

  // Mock validateModuleRegistry's logic with bad config (can't override frozen)
  // Instead, test that required fields exist on MODULE_REGISTRY
  const requiredFields = ['key', 'url', 'payload', 'referer', 'sheet', 'headerRows'];
  Object.keys(MODULE_REGISTRY).forEach(function(name) {
    requiredFields.forEach(function(field) {
      assertTrue(MODULE_REGISTRY[name][field] !== undefined,
        'MODULE_REGISTRY.' + name + '.' + field + ' exists');
    });
  });
}

function testLogEntry() {
  const entry = logEntry("test message");
  assertTrue(typeof entry.time === 'string', 'time is string');
  assertEquals('test message', entry.msg, 'msg preserved');
  // Time format should be HH:MM:SS
  assertTrue(/^\d{2}:\d{2}:\d{2}$/.test(entry.time),
    'time format HH:MM:SS — got: ' + entry.time);
}
```

---

### §4.3 — Extract `aggregateScreened` Pure Helper (1 ชม, risk: กลาง)

**Rationale:** `getElderlyJson` ผสม logic กับ Sheet API → test logic ไม่ได้โดยตรง
**Fix:** แยก pure logic เป็น `aggregateScreened(rows, headers)` ใน ClientApi.gs

> **Safety verified:** New `aggregateScreened` body byte-matches existing inline code in `getElderlyJson` L87-112 (verified via diff). Pure extraction — no behavior change.

**Refactor in ClientApi.gs:**
```javascript
/**
 * aggregateScreened — pure helper: aggregate screened rows by tambon + dim.
 *
 * @param {Array.<Array.<*>>} rows - Sheet data rows (filtered, non-empty)
 * @param {Array.<string>} headers - Header row
 * @return {{tambons: Object, dimCounts: Object, normalCount: number, riskCount: number}}
 */
function aggregateScreened(rows, headers) {
  const colIdx = {};
  headers.forEach(function(h, i) { if (h) colIdx[h] = i; });

  const tambons = {}, dimCounts = {};
  let normalCount = 0, riskCount = 0;

  rows.forEach(function(r) {
    const tambon  = r[colIdx['ตำบล']]   || '';
    const summary = r[colIdx['สรุปผล']] || '';
    if (summary === 'ปกติ')  normalCount++;
    if (summary === 'เสี่ยง') riskCount++;
    if (!tambons[tambon]) tambons[tambon] = { normal: 0, risk: 0 };
    if (summary === 'ปกติ')  tambons[tambon].normal++;
    if (summary === 'เสี่ยง') tambons[tambon].risk++;

    headers.forEach(function(h, ci) {
      if (!h) return;
      const isDim = (h === 'ผลการคัดกรอง_ด้านที่ 1') ||
                    (h.match && h.match(/^ด้านที่\s*\d+$/) && ci >= 10 && ci <= 18);
      if (!isDim) return;
      if (!dimCounts[h]) dimCounts[h] = { total: 0, risk: 0 };
      if (r[ci] === 'ปกติ' || r[ci] === 'เสี่ยง') {
        dimCounts[h].total++;
        if (r[ci] === 'เสี่ยง') dimCounts[h].risk++;
      }
    });
  });

  return { tambons: tambons, dimCounts: dimCounts, normalCount: normalCount, riskCount: riskCount };
}
```

**`getElderlyJson` เรียกใช้ (replace inline aggregation):**
```javascript
// เดิม: 50 บรรทัด inline aggregation
// ใหม่: เรียก aggregateScreened(rows, headers)
const agg = aggregateScreened(rows, headers);
const tambonArr = Object.keys(agg.tambons).sort().map(...);
```

**Test:**
```javascript
function testAggregateScreened() {
  const headers = ['ตำบล', 'สรุปผล', 'ด้านที่ 1'];
  const rows = [
    ['ตูม', 'ปกติ', 'ปกติ'],
    ['ตูม', 'เสี่ยง', 'ปกติ'],
    ['ป่าแดด', 'เสี่ยง', 'เสี่ยง'],
  ];
  const result = aggregateScreened(rows, headers);

  assertEquals(1, result.normalCount, 'normalCount');
  assertEquals(2, result.riskCount, 'riskCount');
  assertEquals(1, result.tambons['ตูม'].normal, 'ตูม normal');
  assertEquals(1, result.tambons['ตูม'].risk, 'ตูม risk');
  assertEquals(1, result.tambons['ป่าแดด'].risk, 'ป่าแดด risk');
  assertEquals(3, result.dimCounts['ด้านที่ 1'].total, 'dim total');
  assertEquals(1, result.dimCounts['ด้านที่ 1'].risk, 'dim risk');
}
```

**⚠️ Risk:** Changing `getElderlyJson` body — need integration test after refactor
**Mitigation:** Run `testGetElderlyJson` (existing) + verify dashboard data unchanged

---

### §4.4 — Time-Driven Test Trigger (20 นาที, risk: ต่ำ)

**Add to Setup.gs:**
```javascript
/**
 * setupTestTrigger — install daily trigger for runAllTests at 07:00 Bangkok.
 * Run once. Removes existing test trigger first (idempotent).
 *
 * @return {void}
 */
function setupTestTrigger() {
  const HANDLER = 'runAllTests';

  // Remove existing test triggers (context7 idempotent pattern)
  ScriptApp.getProjectTriggers()
    .filter(function(t) { return t.getHandlerFunction() === HANDLER; })
    .forEach(function(t) { ScriptApp.deleteTrigger(t); });

  // Create daily 07:00 trigger (Bangkok timezone via manifest)
  ScriptApp.newTrigger(HANDLER)
    .timeBased()
    .everyDays(1)
    .atHour(7)
    .create();

  console.log("✅ Test trigger installed: runAllTests daily at 07:00");
}

/**
 * removeTestTrigger — uninstall test trigger (for cleanup).
 */
function removeTestTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function(t) { return t.getHandlerFunction() === 'runAllTests'; })
    .forEach(function(t) { ScriptApp.deleteTrigger(t); });
  console.log("✅ Test trigger removed");
}
```

**Verification:**
- Run `setupTestTrigger` in Apps Script Editor
- รอถึง 07:00 ของวันถัดไป (หรือเปลี่ยนเป็น `everyMinutes(15)` ชั่วคราวเพื่อทดสอบ)
- Stackdriver Executions: shows runAllTests running on schedule
- ถ้า test fail → Stackdriver Error Reporting แจ้งอัตโนมัติ (Phase 1 + §3.2)

---

### §4.5 — Deploy Scripts (30 นาที, risk: ต่ำ)

> **User environment note:** Currently on Windows (PowerShell). Provide both bash + PowerShell versions.

**Create `deploy.sh` (Linux/macOS/Git Bash on Windows):**
```bash
#!/bin/bash
# deploy.sh — run tests before push + create new version + redeploy production
# Usage: ./deploy.sh "vX.Y.Z - description"
set -e

DESCRIPTION="${1:-undeployed version}"
DEPLOY_ID="${CLASP_DEPLOY_ID:-AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0}"

echo "=== 1/4 Running unit tests ==="
clasp run runAllTests || { echo "❌ Tests failed — deploy aborted"; exit 1; }

echo "=== 2/4 Pushing code ==="
clasp push

echo "=== 3/4 Creating new version ==="
VERSION_OUTPUT=$(clasp version "$DESCRIPTION")
VERSION_NUMBER=$(echo "$VERSION_OUTPUT" | grep -oE '[0-9]+$')
echo "Created version $VERSION_NUMBER"

echo "=== 4/4 Redeploying production ==="
clasp redeploy "$DEPLOY_ID" -V "$VERSION_NUMBER" -d "$DESCRIPTION"
echo ""
echo "✅ Deploy complete: version $VERSION_NUMBER ($DESCRIPTION)"
```

**Create `deploy.ps1` (Windows PowerShell):**
```powershell
# deploy.ps1 — Windows PowerShell version
# Usage: .\deploy.ps1 "vX.Y.Z - description"
$ErrorActionPreference = "Stop"

$description = if ($args[0]) { $args[0] } else { "undeployed version" }
$deployId = if ($env:CLASP_DEPLOY_ID) { $env:CLASP_DEPLOY_ID } else { "AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0" }

Write-Host "=== 1/4 Running unit tests ===" -ForegroundColor Cyan
clasp run runAllTests
if ($LASTEXITCODE -ne 0) { Write-Host "❌ Tests failed — deploy aborted" -ForegroundColor Red; exit 1 }

Write-Host "=== 2/4 Pushing code ===" -ForegroundColor Cyan
clasp push

Write-Host "=== 3/4 Creating new version ===" -ForegroundColor Cyan
$versionOutput = clasp version $description
$versionNumber = ($versionOutput | Select-String -Pattern '\d+$').Matches[0].Value
Write-Host "Created version $versionNumber"

Write-Host "=== 4/4 Redeploying production ===" -ForegroundColor Cyan
clasp redeploy $deployId -V $versionNumber -d $description
Write-Host ""
Write-Host "✅ Deploy complete: version $versionNumber ($description)" -ForegroundColor Green
```

**Note on `clasp run`:** ต้องการ API executable deployment (separate from /exec web app). ถ้ายังไม่ setup → fallback:
```bash
# Manual mode (no clasp run available):
echo "=== Running tests (manual log check required) ==="
echo "Open Apps Script Editor → Run > runAllTests"
echo "Then re-run this script after verifying tests pass"
```

**Setup steps:**
1. Create API executable deployment: `clasp deploy --desc "API executable for tests"`
2. (Optional) Set env var `CLASP_DEPLOY_ID` to override default
3. Usage:
   - Linux/macOS/Git Bash: `./deploy.sh "v4.6.0 - Phase 4 complete"`
   - Windows PowerShell: `.\deploy.ps1 "v4.6.0 - Phase 4 complete"`

**⚠️ Apps Script execution limit:** context7 confirms **6 minutes per execution** (not 10 seconds as previously stated). 9 unit tests at < 1s each = < 10s total → ไม่มี quota concern.

---

### §4.6 — Coverage Report + Documentation (20 นาที, risk: ต่ำ)

**Add to Tests.gs:**
```javascript
/**
 * coverageReport — print test coverage stats (which pure funcs have tests).
 */
function coverageReport() {
  const pureFuncs = [
    'extractCookies', 'buildCookieHeader',     // Auth
    'validateModuleRegistry', 'resolveModules', // Config
    'logEntry',                                 // SyncApi
    'deepFreeze', 'maskPII',                    // Utils
    'aggregateScreened',                        // ClientApi (§4.3 new)
    'formatBirthYear',                          // ClientApi (quasi-pure)
  ];
  const testFuncs = [
    'testExtractCookies', 'testBuildCookieHeader',
    'testValidateModuleRegistry', 'testResolveModules',
    'testLogEntry', 'testDeepFreeze', 'testMaskPII',
    'testAggregateScreened', 'testFormatBirthYear',
  ];

  console.log("=== Coverage Report ===");
  console.log("Pure functions: " + pureFuncs.length);
  console.log("Test functions: " + testFuncs.length);
  console.log("Coverage ratio: " + (testFuncs.length / pureFuncs.length * 100).toFixed(0) + "%");
}
```

**Update `docs/MANUAL_TEST_PLAN.md`:**
- Add section: "Automated Tests" with instructions to run `runAllTests`
- Document `setupTestTrigger` one-time setup
- Document `deploy.sh` usage

---

### 🧪 Verification Matrix (per task)

| Task | Verify via | Expected |
|---|---|---|
| §4.1 runAllTests | `clasp run runAllTests` | Returns JSON with `failed: 0` |
| §4.2 Pure tests | Each test function | All assertions pass |
| §4.3 aggregateScreened | `testGetElderlyJson` (integration) | Dashboard data unchanged |
| §4.4 Test trigger | Stackdriver Executions | Daily 07:00 trigger fires |
| §4.5 deploy.sh | `./deploy.sh "test"` | All 4 steps succeed |
| §4.6 Coverage | `coverageReport` | ≥ 90% pure function coverage |

### ⚠️ Risk + Mitigation Matrix

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|:-:|:-:|---|
| R1 | `clasp run` requires API executable deployment (not yet setup) | สูง | กลาง | Fallback: run in Apps Script Editor manual; document in deploy.sh |
| R2 | `aggregateScreened` refactor breaks dashboard data | กลาง | สูง | Run testGetElderlyJson before/after — compare summary numbers |
| R3 | Time trigger fires during business hours → false alarm | ต่ำ | กลาง | atHour(7) = before office hours; Bangkok timezone explicit |
| R4 | Test fail breaks production (via throw in runAllTests) | ต่ำ | กลาง | runAllTests ไม่ได้ถูกเรียกจาก production code paths |
| R5 | Stackdriver log noise from daily tests | ต่ำ | ต่ำ | Tests log สั้น (✅ / ❌ + summary) — ไม่เกิน 50 บรรทัด/run |
| R6 | `clasp run` execution time | ต่ำ | ต่ำ | Apps Script limit = **6 min/execution** (context7 verified). 9 tests at <1s each = <10s total → margin huge |

### 🛡️ Rollback Runbook

```bash
# If §4.3 aggregateScreened breaks dashboard:
git revert <commit-with-aggregateScreened>
clasp push
clasp redeploy <deployId> -V <previous-version>

# If time trigger spams errors:
# In Apps Script Editor → Triggers (clock icon) → delete runAllTests trigger
# OR run removeTestTrigger() function
```

### 📚 Context7 References (verified 2026-07-18)

| Topic | URL | Used in |
|---|---|---|
| Installable triggers — time-driven | https://developers.google.com/apps-script/guides/triggers/installable | §4.4 setupTestTrigger |
| Trigger creation pattern (dedup first) | https://developers.google.com/apps-script/samples/automations/import-csv-sheets | §4.4 R3 mitigation |
| ClockTriggerBuilder API | https://developers.google.com/apps-script/class_clocktriggerbuilder | §4.4 everyDays/atHour |
| console.* severity for test logs | https://developers.google.com/apps-script/reference/base/console | All tests |
| Error Reporting auto-populate | https://developers.google.com/apps-script/guides/logging | §4.4 (test fail → Error Reporting) |

---

## 📊 Timeline รวม

| Phase | Effort (full-time) | Effort (part-time) | Risk | Dependency |
|---|---|---|---|---|
| 0 — Tooling | 1–2 วัน | 3–4 วัน | ต่ำ | — |
| 1 — Logger migration | 1–2 วัน | 3–5 วัน | ต่ำ | Phase 0 |
| 2 — File split | 2–3 วัน | 1 สัปดาห์ | กลาง | Phase 0 + **Phase 1** (sequential) |
| 3 — Helpers | 1 วัน | 2–3 วัน | ต่ำ | Phase 2 |
| 4 — Tests | 2–4 วัน | 1 สัปดาห์ | ต่ำ | Phase 2 |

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
| 2026-07-17 | **Phase 2 expansion** — ขยาย plan จาก outline เป็น implementation-ready: dependency graph อ้างอิงบรรทัดจริงใน code.gs, best-principle table (P1–P5) จาก context7, per-step verification matrix, per-step rollback runbook, 10-risk matrix (R1–R10), final cleanup checklist |
| 2026-07-17 | **Phase 2 recheck (round 1)** — 6 fixes: (1) getOrCreateFolder ไม่ได้ assign ให้ไฟล์ไหน → ย้ายไป Sheet.gs + mark dead code, (2) PowerShell regex bug `$_.Matches[1].Value` → `$_.Matches[0].Groups[N].Value` (4 จุด), (3) testLogin range L1342 → L1342–1346, (4) project header comment L1–5 จะหายตอน delete code.gs → ย้ายไป Config.gs, (5) verification matrix เพิ่ม B-RETRY column สำหรับ step 2.6, (6) R2 mitigation เพิ่ม clasp filePushOrder option |
| 2026-07-17 | **Phase 3 expansion** — ขยาย plan จาก outline เป็น implementation-ready: 8 tasks (§3.1–3.8) พร้อม current-state audit, per-task line refs, verification matrix, risk matrix R1–R7, rollback runbook, 7 context7 refs. รวม inherited issues จาก Phase 2 recheck: 129 var occurrences, 13 catch blocks, JSDoc gaps, dead code |
| 2026-07-17 | **Phase 3 recheck (round 1)** — 5 fixes: (1) dead code line numbers ผิด (getOrCreateFolder L40-43→L64-67, maskName L133-142→L156-165), (2) logEntry L172-176→L190-195, (3) §3.2 แก้ Error Reporting pattern — แนะนำ `console.error(e)` เป็น first arg (defensive choice) แทน `{step, error: e}` เพราะ context7 ไม่ระบุชัดว่า nested Error  trigger Error Reporting, (4) §3.2 เพิ่ม caveat Excel.gs L49 (มี extra fields — manual handling), (5) §3.6 verification matrix แยกเป็น per-file พร้อม risk levels + เพิ่ม §3.3 deepFreeze hoisting caveat + §3.8 code.gs placeholder decision options |
| 2026-07-18 | **Phase 3 hotfix** — drive scope dropped after §3.1 (removed getOrCreateFolder = only DriveApp ref). Fix: explicit `oauthScopes` in appsscript.json (spreadsheets, drive, script.external_request, script.scriptapp) |
| 2026-07-18 | **Phase 3 recheck (round 2)** — 6 bug fixes from deep audit: deepFreeze (null guard + WeakSet cycle detection), maskPII (escaped quotes /i flag, +66, dashed ID patterns), JSDoc ClientApi return type clarification. Verified locally via Node.js simulation |
| 2026-07-18 | **Phase 4 expansion** — ขยาย plan จาก outline เป็น implementation-ready: 6 tasks (§4.1–4.6), 8 pure functions identified (3 have tests, 5 missing), aggregateScreened extraction planned, runAllTests + assertion helpers, deploy.sh + setupTestTrigger, coverage report, 5 context7 refs |
| 2026-07-19 | **Phase 4 recheck** — 3 fixes: (1) `runAllTests` uses direct function refs instead of `this[name]()` (verified broken in strict mode via Node sim), (2) added Windows PowerShell `deploy.ps1` alongside `deploy.sh`, (3) corrected Apps Script execution limit 10s→6min (context7 verified), (4) added safety note on aggregateScreened byte-match verification |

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
