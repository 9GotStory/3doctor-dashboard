# 3Doctor Dashboard — สสอ.สอง

Google Apps Script Web App สำหรับดึงข้อมูล อสม. และผู้สูงอายุจาก 3doctor.hss.moph.go.th ไปยัง Google Sheets แสดงผลบน dashboard + sync console

## 📚 คู่มือ

- **[docs/USER_GUIDE.md](docs/USER_GUIDE.md)** — คู่มือสำหรับเจ้าหน้าที่ทุกคน (login, troubleshooting)
- **[docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md)** — คู่มือสำหรับ SUPER_ADMIN (จัดการ users, sync, audit)
- [docs/SYSTEM_REVIEW.md](docs/SYSTEM_REVIEW.md) — review ทั้งระบบ 8 ด้าน
- [docs/REFACTOR_PLAN.md](docs/REFACTOR_PLAN.md) — refactor 5 phases detailed plan
- [docs/MANUAL_TEST_PLAN.md](docs/MANUAL_TEST_PLAN.md) — automated + manual test procedures

## 🌐 URLs

| Environment | URL | Version |
|---|---|---|
| **Production** (`/exec`) | https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/exec | @v112 (v5.1.6) |
| **Multi-account workaround** | https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/u/0/exec | สำหรับ user ที่มีหลาย Gmail accounts |
| **Development** (`/dev`) | https://script.google.com/macros/s/AKfycbzqm67A6OOVDfYOQm8FmEe6NpyHz4dq4kwosrbI8Nk/dev | HEAD |

- `?page=sync` ต่อท้าย URL → Sync Console (ต้องมี role SUPER_ADMIN)
- default → Dashboard (ต้อง login ด้วย Google Account)

## 🔐 Authentication (v5.x)

ระบบใช้ Google OAuth 2.0 + PKCE สำหรับ login:
- User login ด้วย Gmail ที่ admin เพิ่มใน USERS sheet
- Role-based access: SUPER_ADMIN / UNIT_ADMIN / STAFF
- Session 1 ชม. + rolling refresh (active users ไม่ต้อง login ใหม่)
- Data scoping: UNIT_ADMIN/STAFF เห็นเฉพาะข้อมูล รพ.สต. ตัวเอง

ดูรายละเอียดเพิ่มเติมที่ [docs/USER_GUIDE.md](docs/USER_GUIDE.md) และ [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md)

## 🚀 Deploy workflow

### Automated (แนะนำ)

```powershell
# Windows PowerShell
.\deploy.ps1 "vX.Y.Z - description"
```

```bash
# Linux / macOS / Git Bash
./deploy.sh "vX.Y.Z - description"
```

Scripts ทำงาน:
1. `clasp run runAllTests` (skip ถ้าไม่มี API executable deployment — แจ้งเตือน manual)
2. `clasp push`
3. `clasp version " vX.Y.Z - description"`
4. `clasp redeploy <prod-deploy-id> -V <new-version> -d "..."`

### Manual (ถ้า deploy scripts ไม่ available)

```bash
clasp push
clasp version "vX.Y.Z - description"
clasp redeploy "AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0" -V <NEW_VERSION> -d "vX.Y.Z"
```

## 🔄 Rollback

```bash
clasp versions                                  # ดู version ทั้งหมด
clasp redeploy "<prod-deploy-id>" -V <PREV_VER> -d "rollback: bug in vX.Y.Z"
```

Git rollback (ระดับไฟล์):
```bash
git log --oneline
git checkout <tag-or-hash> -- src/Foo.gs
clasp push
```

## 📁 Project structure

```
3Doctor/
├── .clasp.json              ← clasp config (sensitive — ใน .gitignore)
├── .gitignore
├── appsscript.json          ← Apps Script manifest (explicit oauthScopes)
├── deploy.sh                ← bash deploy script (test-first)
├── deploy.ps1               ← PowerShell deploy script
├── index.html               ← public dashboard
├── sync.html                ← sync console (PIN protected)
├── docs/
│   ├── SYSTEM_REVIEW.md
│   ├── BUG_ALL_FIX_PLAN.md
│   ├── PHASE_1_PLAN.md
│   ├── REFACTOR_PLAN.md     ← refactor 5 phases (Phase 0-4 complete)
│   └── MANUAL_TEST_PLAN.md  ← automated + manual test procedures
├── src/                     ← modular backend (Phase 2 split)
│   ├── Config.gs            ← CONFIG + MODULE_REGISTRY + resolveModules + deepFreeze consumer
│   ├── Entry.gs             ← doGet (web app entry)
│   ├── Auth.gs              ← doLogin + cookie helpers
│   ├── Sheet.gs             ← SpreadsheetApp + META helpers
│   ├── Excel.gs             ← fetchExcel + parseAndStore (Drive API multipart)
│   ├── Retry.gs             ← auto-retry triggers + cache invalidation
│   ├── ClientApi.gs         ← dashboard JSON endpoints + aggregateScreened pure helper
│   ├── Fetch.gs             ← fetchAll + retryFetch + fetchModuleWithRetry
│   ├── SyncApi.gs           ← sync.html endpoints (PIN-protected)
│   ├── Setup.gs             ← setCredentials + setupTrigger + setupTestTrigger
│   ├── Tests.gs             ← runAllTests + 13 test functions + assertions
│   └── Utils.gs             ← deepFreeze + maskPII helpers
└── README.md                ← (ไฟล์นี้)
```

## 🔐 Secrets (เก็บใน ScriptProperties — encrypted at rest)

```bash
# Apps Script Editor → Run > setCredentials()
# → UI.prompt → ใส่ PID + Password → save to ScriptProperties
```

## 🧪 Tests

### Automated (run daily 07:00 Bangkok via trigger)

```bash
# Manual run (Apps Script Editor → Run > runAllTests)
# OR via clasp (ถ้ามี API executable deployment)
clasp run runAllTests
```

**9 pure tests** (Phase 4 §4.1-4.3):
- testResolveModules, testDeepFreeze, testMaskPII
- testFormatBirthYear, testExtractCookies, testBuildCookieHeader
- testValidateModuleRegistry, testLogEntry, testAggregateScreened

**4 integration tests** (manual only):
- testLogin, testApi, testGetElderlyJson, testGetElderlyScreened

**Coverage:** 100% pure functions (9/9) — รันเสร็จ < 1 วินาที

### Auto-test setup

```bash
# ติดตั้ง daily trigger (run once — idempotent):
# Apps Script Editor → Run > setupTestTrigger
# (remove with removeTestTrigger)
```

ถ้า test fail → Stackdriver Error Reporting แจ้งอัตโนมัติ (Phase 1 + §3.2 pattern)

## 📚 เอกสาร

- `docs/SYSTEM_REVIEW.md` — review ทั้งระบบ 8 ด้าน (Phase 0)
- `docs/BUG_ALL_FIX_PLAN.md` — bug ALL fix plan + 4 recheck rounds
- `docs/PHASE_1_PLAN.md` — Logger → console.* migration
- `docs/REFACTOR_PLAN.md` — refactor 5 phases detailed plan (Phase 0-4 complete)
- `docs/MANUAL_TEST_PLAN.md` — automated + manual test procedures

## 🏷️ Current version

**v4.6.2** (19 Jul 2026) — Phase 4 complete

- ✅ **Phase 0** (Tooling): git + clasp + backup
- ✅ **Phase 1** (Logger): Logger.log → console.* (Stackdriver + Error Reporting)
- ✅ **Phase 2** (File Split): 1,425-line monolith → 12 modular src/*.gs files
- ✅ **Phase 3** (Cleanup): dead code removal + deepFreeze + maskPII + var→let/const + JSDoc
- ✅ **Phase 4** (Tests): runAllTests + 9 pure tests (100% coverage) + daily auto-trigger
- ⏳ **Phase 5** (Hardening): optional — LINE notify + health check endpoint

Manual tests: A1-A6, B1, B6, B7, C1 — ผ่านทั้งหมด
