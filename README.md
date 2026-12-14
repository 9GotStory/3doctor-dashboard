# 3Doctor Dashboard — สสอ.สอง

Google Apps Script backend + React/Cloudflare Pages frontend สำหรับดึงข้อมูล อสม. และผู้สูงอายุจาก 3doctor.hss.moph.go.th ไปยัง Google Sheets แสดงผลบน dashboard + sync console

## 📚 คู่มือและเอกสาร SSOT

### คู่มือใช้งานและทดสอบ
- **[docs/USER_GUIDE.md](docs/USER_GUIDE.md)** — คู่มือสำหรับเจ้าหน้าที่ทุกคน (login, troubleshooting)
- **[docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md)** — คู่มือสำหรับ SUPER_ADMIN (จัดการ users, tambon scoping, sync, audit)
- **[docs/MANUAL_TEST_PLAN.md](docs/MANUAL_TEST_PLAN.md)** — automated + offline verification gate + manual test procedures (incl. mobile responsive Section D)

### Governance, Domain, Product & Design SSOT
- **[AGENTS.md](AGENTS.md)** — Canonical Project Rules SSOT สำหรับ AI agents (`CLAUDE.md` import ผ่าน `@AGENTS.md`)
- **[docs/agent-workflow.md](docs/agent-workflow.md)** — Proportional Workflow, 3-Tier UI Overlay, Graceful Degradation และ Two-Layer Acceptance Verification
- **[PRODUCT.md](PRODUCT.md)** — As-Is Product Truth & Core Modules
- **[DESIGN.md](DESIGN.md)** — As-Is Design System Snapshot (Open `DESIGN.md` Spec — Mandatory PO Design Approval Gate)
- **[GLOSSARY.md](GLOSSARY.md)** — Canonical Domain Vocabulary & 8-Sheet Entity Mapping
- **[docs/adr/](docs/adr/)** — Architecture Decision Records (`0001`–`0005`)
- **[docs/agents/](docs/agents/)** — Issue Tracker (`issue-tracker.md`), Triage Labels (`triage-labels.md`), Domain Metadata (`domain.md`)
- **[docs/archive/README.md](docs/archive/README.md)** — ดัชนีเอกสารประวัติศาสตร์ v4.x และไฟล์ legacy HTML ที่ย้ายเข้าคลังเก็บ

## 🌐 URLs

| Environment | URL | Version |
|---|---|---|
| **Frontend (Cloudflare Pages)** | https://3doctor-dashboard.pages.dev | HEAD |
| **Apps Script API** (`/exec`) | https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/exec | @v133 (v5.3.6) |
| **Multi-account workaround** | https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/u/0/exec | สำหรับ user ที่มีหลาย Gmail accounts (กรณีเปิด `/exec` โดยตรง) |
| **Development** (`/dev`) | https://script.google.com/macros/s/AKfycbzqm67A6OOVDfYOQm8FmEe6NpyHz4dq4kwosrbI8Nk/dev | HEAD |

- `https://3doctor-dashboard.pages.dev/` → Dashboard (ต้อง login ด้วย Google Account)
- `https://3doctor-dashboard.pages.dev/sync` → Sync Console (ต้องมี role `SUPER_ADMIN`)

## 🔐 Authentication (v5.x)

ระบบใช้ Google OAuth 2.0 + PKCE สำหรับ login:
- User login ด้วย Gmail ที่ admin เพิ่มใน `USERS` sheet (`active=true`)
- Role-based access: `SUPER_ADMIN` / `UNIT_ADMIN` / `STAFF`
- Session 1 ชม. + rolling refresh (active users ไม่ต้อง login ใหม่)
- Tambon scoping (fail-closed): `UNIT_ADMIN` / `STAFF` เห็นเฉพาะข้อมูลตาม `ตำบล` ที่ระบุใน `USERS.tambon` (`computeUserScope` → `filterByTambon`) และระบบปกปิดชื่อส่วนบุคคลฝั่งเซิร์ฟเวอร์ (PDPA `maskName`) โดยอัตโนมัติ

ดูรายละเอียดเพิ่มเติมที่ [docs/USER_GUIDE.md](docs/USER_GUIDE.md), [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) และ [docs/adr/0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md](docs/adr/0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md)

## 🚀 Deploy workflow

### Backend (Apps Script — Fail-Closed Manual Scripts)

```powershell
# Windows PowerShell
$env:LAST_DEPLOYED_REF = "<verified-commit-or-tag>"
.\deploy.ps1 "vX.Y.Z - description"
```

```bash
# Linux / macOS / Git Bash
LAST_DEPLOYED_REF=<verified-commit-or-tag> ./deploy.sh "vX.Y.Z - description"
```

Scripts ทำงานแบบ **fail-closed** (ไม่มี bypass prompt — ดู [ADR-0005](docs/adr/0005-governance-isolation-and-deployment-guards.md)):
1. ตรวจ clean git working tree
2. ตรวจ Last Deployed Baseline ที่ยืนยันได้ (`LAST_DEPLOYED_REF` หรือ tag `gas-deployed/*` — ห้ามใช้ `HEAD~1`)
3. ตรวจว่ามี GAS runtime delta จริง (`appsscript.json` หรือ `src/*.gs` ยกเว้น `src/Tests.gs`)
4. รัน unified offline verification gate (`npm run verify`) — abort ทันทีถ้าไม่ผ่าน
5. ขอการยืนยัน `DEPLOY` แบบชัดเจนก่อน `clasp push` → `clasp version` → `clasp redeploy`

### Manual (ถ้า deploy scripts ไม่ available)

```bash
# ผ่าน offline verification gate ก่อนเสมอ
npm run verify
gitleaks dir . --redact=100

# Backend (Apps Script — human-approved only)
clasp push
clasp version "vX.Y.Z - description"
clasp redeploy "AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0" -V <NEW_VERSION> -d "vX.Y.Z"
```

### Frontend (Cloudflare Pages — `3doctor-dashboard`)

```bash
npm --prefix frontend ci      # ติดตั้ง dependencies (online step)
npm run verify                # ผ่าน offline gate + offline vite build
# Deploy ไป Cloudflare Pages (project: 3doctor-dashboard → https://3doctor-dashboard.pages.dev):
# - git push (ตาม Cloudflare Pages Git integration + Build Watch Paths guard ใน ADR-0005)
# - หรือ `wrangler pages deploy frontend/dist --project-name=3doctor-dashboard` (manual, human-approved only)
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
3doctor-dashboard/
├── .clasp.json              ← local clasp config (untracked — ใน .gitignore)
├── .clasp.json.example      ← placeholder template สำหรับ .clasp.json
├── .claspignore             ← GAS upload manifest filter (strictly 14 files)
├── .gitignore
├── .nvmrc                   ← Node.js 26 LTS pin
├── .github/                 ← quality-only CI workflow + issue/PR templates
├── AGENTS.md                ← Canonical Project Rules SSOT
├── CLAUDE.md                ← single-line Claude Code adapter (@AGENTS.md)
├── PRODUCT.md               ← As-Is Product Truth
├── DESIGN.md                ← As-Is Design System Snapshot
├── GLOSSARY.md              ← Canonical Domain Glossary & 8-Sheet Mapping
├── appsscript.json          ← Apps Script manifest (explicit oauthScopes)
├── package.json             ← root offline verification gate (`npm run verify`)
├── deploy.sh                ← fail-closed bash deploy script
├── deploy.ps1               ← fail-closed PowerShell deploy script
├── scripts/                 ← offline governance, .claspignore, GAS & frontend verifiers
├── tests/                   ← offline GAS 4-seam harness & deploy-guard tests
├── docs/                    ← operational guides, workflow, ADRs, agent metadata & archive
│   ├── USER_GUIDE.md, ADMIN_GUIDE.md, MANUAL_TEST_PLAN.md
│   ├── agent-workflow.md
│   ├── adr/                 ← Architecture Decision Records (0001–0005)
│   ├── agents/              ← issue-tracker, triage-labels, domain metadata
│   └── archive/             ← legacy-index.html + historical v4.x plans
├── src/                     ← modular Apps Script backend (13 files)
│   ├── Config.gs, Entry.gs, Auth.gs, Sheet.gs, Excel.gs, Retry.gs
│   ├── ClientApi.gs, Fetch.gs, SyncApi.gs, Setup.gs, Tests.gs, Utils.gs
│   └── UserAuth.gs          ← OAuth + PKCE + RBAC + Tambon scoping
├── frontend/                ← React 19 + Vite 8 + Tailwind v4 (Cloudflare Pages)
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

## 🧪 Tests & Offline Verification Gate

### Local Offline Verification (ไม่ต้องใช้ GAS credentials หรือ internet)

```bash
# 1. Dependency installation (online, รันแยกต่างหาก)
npm --prefix frontend ci

# 2. Unified offline verification gate
npm run verify

# 3. Secret scan (แยกจาก PDPA/synthetic verifier; ต้องได้ 0 leaks)
gitleaks dir . --redact=100
gitleaks git . --redact=100
```

`npm run verify` ครอบคลุม 5 ขั้นตอน:
- `verify:governance` — governance hygiene (`CLAUDE.md`, zero bundled skills/hooks/MCP, untracked `.clasp.json`, `.impeccable/` ignore, quality-only CI) + แยกตรวจ PDPA / synthetic fixtures (`verify:pdpa`)
- `verify:claspignore` — offline manifest check ยืนยัน strictly `appsscript.json` + 13 `src/*.gs`
- `verify:gas` — static UTF-8/syntax check + Node VM GAS 4-seam harness (`runAllTests()`, PKCE RFC vectors, AuthZ/Tambon/PDPA fakes, fail-fast Seam D stubs)
- `verify:deploy-guards` — positive/negative tests สำหรับ fail-closed `deploy.sh` / `deploy.ps1`
- `verify:frontend` — `oxlint`, `tsc -b --noEmit`, `vitest run`, และ offline `vite build`

### Apps Script `runAllTests` (run daily 07:00 Bangkok via trigger)

```bash
# Offline (ผ่าน Node VM harness)
npm run verify:gas

# Live Apps Script Editor → Run > runAllTests
```

**17 pure tests** (`100%` pure coverage — 17/17 ใน `src/Tests.gs`):
- Core & Data: `testResolveModules`, `testDeepFreeze`, `testMaskPII`, `testMaskName`, `testFormatBirthYear`, `testExtractCookies`, `testBuildCookieHeader`, `testValidateModuleRegistry`, `testLogEntry`, `testAggregateScreened`
- AuthZ & Tambon Scoping: `testNormalizeEmail`, `testHasRole`, `testFilterByTambon`, `testComputeUserScope`
- PKCE Crypto: `testBase64UrlEncodeBytes`, `testGenerateCodeVerifier`, `testComputeCodeChallenge`

**4 integration tests** (manual only — excluded from offline runs):
- `testLogin`, `testApi`, `testGetElderlyJson`, `testGetElderlyScreened`

### Auto-test setup

```bash
# ติดตั้ง daily trigger (run once — idempotent):
# Apps Script Editor → Run > setupTestTrigger
# (remove with removeTestTrigger)
```

ถ้า test fail → Stackdriver Error Reporting แจ้งอัตโนมัติ (Phase 1 + §3.2 pattern)

## 📚 เอกสารเพิ่มเติม

- [AGENTS.md](AGENTS.md) / [docs/agent-workflow.md](docs/agent-workflow.md) — กฎการทำงานและ workflow สำหรับ multi-agent และ frontend design
- [PRODUCT.md](PRODUCT.md) / [DESIGN.md](DESIGN.md) / [GLOSSARY.md](GLOSSARY.md) — As-Is Product, Design System และ Domain Glossary
- [docs/adr/0001-react-cloudflare-frontend-and-gas-sheets-backend.md](docs/adr/0001-react-cloudflare-frontend-and-gas-sheets-backend.md) — Decoupled Frontend/GAS Architecture
- [docs/adr/0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md](docs/adr/0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md) — OAuth 2.0 + PKCE, RBAC, Tambon Scoping & PDPA Masking
- [docs/adr/0003-offline-verification-gate-and-gas-testing-seams.md](docs/adr/0003-offline-verification-gate-and-gas-testing-seams.md) — Offline Verification Gate & GAS 4-Seam Strategy
- [docs/adr/0004-global-first-multi-agent-and-frontend-design-baseline.md](docs/adr/0004-global-first-multi-agent-and-frontend-design-baseline.md) — Global-First Multi-Agent Governance Baseline
- [docs/adr/0005-governance-isolation-and-deployment-guards.md](docs/adr/0005-governance-isolation-and-deployment-guards.md) — Governance Isolation & Fail-Closed Deployment Guards
- [docs/archive/README.md](docs/archive/README.md) — ดัชนีเอกสารประวัติศาสตร์ v4.x และไฟล์ legacy HTML ที่ย้ายเข้าคลังเก็บ
- [docs/MANUAL_TEST_PLAN.md](docs/MANUAL_TEST_PLAN.md) — automated + offline gate + manual test procedures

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
