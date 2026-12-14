# 3Doctor Dashboard — สสอ.สอง

Google Apps Script backend + React/Cloudflare Pages frontend สำหรับดึงข้อมูล อสม. และผู้สูงอายุจาก 3doctor.hss.moph.go.th ไปยัง Google Sheets แสดงผลบน dashboard + sync console

## 📚 คู่มือ

- **[docs/USER_GUIDE.md](docs/USER_GUIDE.md)** — คู่มือสำหรับเจ้าหน้าที่ทุกคน (login, troubleshooting)
- **[docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md)** — คู่มือสำหรับ SUPER_ADMIN (จัดการ users, sync, audit)
- [docs/archive/SYSTEM_REVIEW.md](docs/archive/SYSTEM_REVIEW.md) — archived v4.0.0 system review (historical snapshot)
- [docs/archive/REFACTOR_PLAN.md](docs/archive/REFACTOR_PLAN.md) — archived v4.x refactor plan (historical snapshot)
- [docs/MANUAL_TEST_PLAN.md](docs/MANUAL_TEST_PLAN.md) — automated + manual test procedures (incl. mobile responsive Section D)

## 🌐 URLs

| Environment | URL | Version |
|---|---|---|
| **Frontend (Cloudflare Pages)** | https://3doctor.pages.dev | HEAD |
| **Apps Script API** (`/exec`) | https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/exec | @v133 (v5.3.6) |
| **Multi-account workaround** | https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/u/0/exec | สำหรับ user ที่มีหลาย Gmail accounts |
| **Development** (`/dev`) | https://script.google.com/macros/s/AKfycbzqm67A6OOVDfYOQm8FmEe6NpyHz4dq4kwosrbI8Nk/dev | HEAD |

- `/sync` → Sync Console (ต้องมี role SUPER_ADMIN)
- `/` → Dashboard (ต้อง login ด้วย Google Account)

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
# Backend (Apps Script)
clasp push
clasp version "vX.Y.Z - description"
clasp redeploy "AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0" -V <NEW_VERSION> -d "vX.Y.Z"
```

### Frontend (Cloudflare Pages)

```bash
cd frontend
npm run build              # build to frontend/dist/
# Push to Cloudflare Pages via:
# - git push (ถ้าเชื่อมกับ Cloudflare Pages Git integration) — auto-deploy
# - หรือ `wrangler pages deploy dist --project-name=3doctor` (manual)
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
├── docs/                    ← all documentation
├── src/                     ← modular Apps Script backend (12 files)
│   ├── Config.gs, Entry.gs, Auth.gs, Sheet.gs, Excel.gs, Retry.gs
│   ├── ClientApi.gs, Fetch.gs, SyncApi.gs, Setup.gs, Tests.gs, Utils.gs
│   └── UserAuth.gs          ← OAuth + role-based access (Phase 5)
├── frontend/                ← React + Vite + Tailwind v4 (Cloudflare Pages)
│   ├── src/
│   │   ├── components/ui/   ← shadcn/ui primitives + MobileCardList
│   │   ├── features/        ← ncds/, carb/, elderly/, sync/, auth/
│   │   ├── hooks/           ← use-auth, use-media-query
│   │   ├── pages/           ← dashboard, login, sync-console, auth-callback, 404
│   │   └── lib/             ← api client, auth, utils
│   ├── public/_redirects    ← Cloudflare Pages SPA routing
│   └── package.json
└── README.md                ← (ไฟล์นี้)
```

> **Legacy HTML:** อดีต `index.html` ถูกย้ายไปที่ [docs/archive/legacy-index.html](docs/archive/legacy-index.html) (frontend React ใน `frontend/` แทนที่แล้ว; ดูรายละเอียดใน [docs/archive/README.md](docs/archive/README.md))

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

**19 pure tests** (Phase 4 §4.1-4.3 + Phase 5 + R-series verification):
- Phase 4: testResolveModules, testDeepFreeze, testMaskPII, testFormatBirthYear, testExtractCookies, testBuildCookieHeader, testValidateModuleRegistry, testLogEntry, testAggregateScreened
- Phase 5: testNormalizeEmail, testInjectUnit, testHasRole, testFilterByUnits, testComputeUserScope, testPadToFiveDigits, testGetUnitSource
- Auth: testBase64UrlEncodeBytes, testGenerateCodeVerifier, testComputeCodeChallenge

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

- [docs/archive/README.md](docs/archive/README.md) — ดัชนีเอกสารประวัติศาสตร์ v4.x และไฟล์ legacy HTML ที่ย้ายเข้าคลังเก็บ
- [docs/archive/SYSTEM_REVIEW.md](docs/archive/SYSTEM_REVIEW.md) — historical v4.0.0 system review
- [docs/archive/BUG_ALL_FIX_PLAN.md](docs/archive/BUG_ALL_FIX_PLAN.md) — historical v4.x bug ALL fix plan
- [docs/archive/PHASE_1_PLAN.md](docs/archive/PHASE_1_PLAN.md) — historical v4.x Logger → console.* migration plan
- [docs/archive/REFACTOR_PLAN.md](docs/archive/REFACTOR_PLAN.md) — historical v4.x refactor 5 phases plan
- `docs/MANUAL_TEST_PLAN.md` — automated + manual test procedures

## 🏷️ Current version

**v5.4.0** (28 Jul 2026) — Responsive mobile redesign

- ✅ **v5.0** — Google OAuth + PKCE + role-based access (SUPER_ADMIN / UNIT_ADMIN / STAFF)
- ✅ **v5.2** — React frontend on Cloudflare Pages + Apps Script API mode
- ✅ **v5.3** (Phase 5) — Per-unit data scoping + autoPopulateUnits + Header UX + 19 tests
- ✅ **v5.4** — Mobile responsive redesign (phases R1-R7)
  - Wide tables (NCDs, CARB) → card list pattern on mobile
  - Narrow tables (Elderly) → sticky first-column + horizontal scroll
  - Charts dynamic height + axis label fixes
  - Filter bar 2-col grid + 40px touch targets + iOS-zoom-safe inputs
  - Verified on iPhone SE (375px), iPad Mini (768px), desktop (1280px)

Manual tests: A1-A6, B1, B6, B7, C1, **D1-D9 (mobile)** — ผ่านทั้งหมด
