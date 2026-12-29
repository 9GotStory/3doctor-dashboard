# 3Doctor Dashboard — สสอ.สอง

Single Cloudflare Worker (React 19 Static Assets + Hono API) + Cloudflare D1 (**19 ตาราง**) สำหรับ **สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง, อำเภอสอง จังหวัดแพร่)** ดึงข้อมูล อสม., ผู้สูงอายุ และทะเบียนประชากรจาก `3doctor.hss.moph.go.th` มาแสดงผลหลายปีงบประมาณพร้อมสิทธิ์ระดับหน่วยบริการ (Service-Unit Scoping), ระบบจัดการ `/admin`, ทะเบียนประชากร `/personal` และ Sync Console `/sync`

## 📚 คู่มือและเอกสาร SSOT

### คู่มือใช้งาน, ผู้ดูแล และปฏิบัติการ
- **[docs/USER_GUIDE.md](docs/USER_GUIDE.md)** — คู่มือสำหรับเจ้าหน้าที่ทุกคน (เข้าสู่ระบบ, ภาพรวม, YoY, NCDs, CARB, ผู้สูงอายุ, ทะเบียนประชากร `/personal` และการแก้ปัญหาเบื้องต้น)
- **[docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md)** — คู่มือสำหรับ `SUPER_ADMIN` (หน้า `/admin` 3 แท็บ, 4-Tier RBAC, Service-Unit Scoping, `/sync`, Auto-Sync รายวัน/รายสัปดาห์ และฐานข้อมูล D1)
- **[docs/deployment.md](docs/deployment.md)** — คู่มือ Provision D1, Worker Secrets, Remote Migrations, Legacy Import, Deploy (`pnpm deploy:staging` / `pnpm deploy:production`), Systemd Timers และ Rollback
- **[docs/MANUAL_TEST_PLAN.md](docs/MANUAL_TEST_PLAN.md)** — แผนการทดสอบอัตโนมัติ (`pnpm verify`), offline browser QA และ live staging/production verification

### Governance, Domain, Product & Design SSOT
- **[AGENTS.md](AGENTS.md)** — Canonical Project Rules SSOT สำหรับ AI agents (`CLAUDE.md` เป็น adapter บรรทัดเดียว `@AGENTS.md`)
- **[docs/agent-workflow.md](docs/agent-workflow.md)** — Proportional Execution Workflow, 3-Tier UI Overlay, Graceful Degradation และ Two-Layer Acceptance Verification
- **[PRODUCT.md](PRODUCT.md)** — As-Is Product Truth & Core Modules (v6.x)
- **[DESIGN.md](DESIGN.md)** — As-Is Design System Snapshot (Open `DESIGN.md` Spec — Mandatory PO Design Approval Gate)
- **[GLOSSARY.md](GLOSSARY.md)** — Canonical Domain Vocabulary & 18-Table D1 Entity Mapping
- **[docs/adr/](docs/adr/)** — Architecture Decision Records (`0001`–`0030`)
- **[docs/agents/](docs/agents/)** — Issue Tracker (`issue-tracker.md`), Triage Labels (`triage-labels.md`), Domain Metadata (`domain.md`)
- **[docs/archive/README.md](docs/archive/README.md)** — ดัชนีเอกสารประวัติศาสตร์ v4.x–v5.x และไฟล์ legacy HTML

## 🌐 สถาปัตยกรรมและเส้นทางใช้งาน (v6.x)

ระบบทำงานเป็น **Single Cloudflare Worker + Static Assets + Cloudflare D1** (Cloudflare Workers + D1 Paid Plan, [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md)):

| Environment | Worker Name | D1 Database | หมายเหตุ |
| --- | --- | --- | --- |
| **Production** | `3doctor` | `3doctor-dashboard-db-production` | ใช้งานจริงสำหรับ สสอ.สอง และ 17 หน่วยบริการ |
| **Staging** | `3doctor-staging` | `3doctor-dashboard-db-staging` | ทดสอบก่อนปล่อยขึ้น Production |
| **Local Dev** | `3doctor-dashboard-local` | `00000000-0000-0000-0000-000000000000` | Miniflare + Local SQLite D1 เท่านั้น (ห้าม deploy) |

| Route | สิทธิ์ที่เข้าถึงได้ | ความสามารถหลัก |
| --- | --- | --- |
| `/` | ทุก Role ที่ `active = 1` | Dashboard หลายปีงบประมาณ: **ภาพรวม** ของอำเภอหรือของหน่วยบริการแห่งเดียว (+ YoY & ผลงานตามช่วงเวลา), **5 บทบาท NCDs**, **นับคาร์บ**, **คัดกรองผู้สูงอายุ** (ความคืบหน้า + ผลการคัดกรอง + รายชื่อและใบงาน) |
| `/personal` | `SUPER_ADMIN`, `ADMIN` | **ทะเบียนประชากร 3 หมอ** (Read-Only): แท็บ `กลุ่มเปราะบาง` (ผู้ดูแลของผู้ที่ติดบ้านหรือติดเตียง จำนวนรายหน่วยบริการและหมู่บ้าน + ดาวน์โหลด Excel เฉพาะยอดรวม), แท็บ `ประชากรในทะเบียน` (โครงสร้างอายุ และผู้สูงอายุที่ยังไม่ได้จัดกลุ่ม), แท็บ `3 หมอและ อสม.` (หน่วยบริการที่ประชากรยังมีหมอไม่ครบ จำนวนประชากรที่ อสม. แต่ละคนดูแล และอายุของ อสม.), แท็บ `ความครบถ้วน` (ช่องข้อมูลที่ยังบันทึกไม่ครบรายหน่วยบริการ และข้อควรระวังเมื่ออ่านข้อมูล) และแท็บ `ทะเบียนรายชื่อ` (ตัวกรอง + สรุปยอด Excel เฉพาะยอดรวม + Detail Modal ถอดรหัส CID พร้อม audit log) |
| `/admin` | `SUPER_ADMIN` เท่านั้น | **Admin Portal** 3 แท็บ: จัดการผู้ใช้งาน (`users`), ดูหน่วยบริการและหมู่บ้านที่รับผิดชอบ ซึ่งแก้ไขที่ `thaiphc` และดูบันทึกการใช้งาน (`audit_log`) |
| `/sync` | `SUPER_ADMIN` เท่านั้น | **ซิงก์ข้อมูล** (Sync Console) (Dark operational surface): ดึงข้อมูลผ่าน Worker Proxy-Fetch (`colo: "BKK"`), แปลง `.xlsx` นอก Worker, `content_hash` skip, atomic `sync_run_id` swap และ 2-Stage `PERSONAL` sync |

> **Legacy Rollback Baseline:** ระบบ Apps Script `@160` + Google Sheets + Cloudflare Pages (`https://3doctor-dashboard.pages.dev`) ถูกเก็บไว้ใน git tag `gas-deployed/v5.7.0`

## 🔐 Authentication, 4-Tier RBAC & PDPA

- **Google OAuth 2.0 + PKCE (S256):** ใช้ single-use `oauth_states` ใน D1 และคุกกี้ `HttpOnly; Secure; SameSite=Lax` (`1 ชม.` rolling TTL เก็บเฉพาะ SHA-256 `token_hash` ใน D1 `sessions` + JOIN สดกับ `users.active = 1` เพื่อปิดสิทธิ์ได้ทันที) พร้อม same-origin CSRF (`X-Requested-With: 3doctor-spa`)
- **Four-Tier RBAC ([ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md)):**
  - `SUPER_ADMIN` — ระดับอำเภอ (เห็นข้อมูลทุกหน่วยบริการ ไม่ปกปิดชื่อ + `/personal` + `/admin` + `/sync`)
  - `ADMIN` — เจ้าหน้าที่ สสอ.สอง (เห็นข้อมูลทุกหน่วยบริการ ไม่ปกปิดชื่อ + `/personal`; ไม่มีสิทธิ์ `/admin`, `/sync`)
  - `UNIT_ADMIN` / `STAFF` — ระดับ รพ.สต. (จำกัดสิทธิ์ตามหน่วยบริการที่รับผิดชอบ **Service-Unit Scoping** [ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md) + เห็นชื่อเต็มเฉพาะในหน่วยบริการของตนเอง [ADR-0019](docs/adr/0019-unit-users-read-names-of-their-own-unit.md) + ไม่มีสิทธิ์ `/personal`, `/admin`, `/sync`)
- **PDPA Data Minimization & Encryption:**
  - `elderly_wait_records` และ `elderly_ok_records` เก็บ `เลขบัตรประชาชน` เฉพาะแบบที่ต้นทางปิดไว้ (8 หลักแรก ตามด้วย X) หากต้นทางส่งเลขเต็ม parser จะตัดให้เหลือ 8 หลักแรก และ SQL `CHECK` constraint ไม่รับตัวเลข 13 หลักติดกัน ไม่มีหน้าเว็บ ไฟล์ดาวน์โหลด หรือ log ใดแสดงเลขนี้ ([ADR-0027](docs/adr/0027-keep-every-column-the-source-sends.md))
  - `personal_records` เข้ารหัสเลขบัตรประชาชนและเลขบัตร อสม. ด้วย **AES-256-GCM** (`PERSONAL_PII_KEY`) + `cid_masked` + `cid_hmac` blind index และเก็บทุกช่องของทะเบียนต้นทางที่ไม่มีคอลัมน์ของตัวเองไว้ใน `source_fields_json` โดยเข้ารหัสค่าที่มีเลขบัตรประชาชน และบันทึก `VIEW_PERSONAL_DETAIL` ใน `audit_log` ทุกครั้งที่เปิดรายละเอียด

## 🚀 Deployment & Auto-Sync Workflow

### 1. Deploy Staging / Production (Fail-Closed Manual Scripts)

ระบบใช้ [scripts/deploy-worker.mjs](scripts/deploy-worker.mjs) เพื่อป้องกันการเผลอ deploy build ของ `3doctor-dashboard-local` ขึ้น Cloudflare:

```bash
# 1. ตรวจสอบ offline verification gate และ secret scan ก่อนเสมอ
pnpm verify
gitleaks dir . --redact=100

# 2. หากมี schema migration ใหม่ ให้ apply migrations ก่อน deploy เสมอ (Migrations-First)
pnpm exec wrangler d1 migrations apply DB --remote --env staging
pnpm deploy:staging

# 3. หลังทดสอบ Staging ผ่านแล้ว จึงปล่อย Production
pnpm exec wrangler d1 migrations apply DB --remote --env production
pnpm deploy:production
```

สคริปต์ `pnpm deploy:staging` / `pnpm deploy:production` ทำงานแบบ **fail-closed**:
1. รัน `deployment-preflight.mjs` ตรวจ `wrangler.jsonc`
2. สั่ง `CLOUDFLARE_ENV=<env> pnpm build`
3. ตรวจสอบไฟล์ redirect `.wrangler/deploy/config.json` และเนื้อหา `wrangler.json` เป้าหมาย (`name`, `targetEnvironment`, `vars.APP_ENV`, และ D1 `database_id`) ให้ตรงกับ `wrangler.jsonc` ก่อนเรียก `wrangler deploy`

> **Quality-Only CI:** GitHub Actions ใช้ `permissions: contents: read` เท่านั้น ไม่มี deploy secrets หรือ `wrangler deploy` อัตโนมัติใน CI

### 2. Auto-Sync บนเครื่องในประเทศไทย (`scripts/th-sync-runner.mjs`)

เนื่องจาก `3doctor.hss.moph.go.th` จำกัดเฉพาะ IP ในประเทศไทย จึงรัน `scripts/th-sync-runner.mjs` ผ่าน `systemd --user` timers บนเครื่องในประเทศไทย (Cloudflare Anycast route ผ่าน `colo: "BKK"` อัตโนมัติ, ใช้ `SYNC_RUNNER_TOKEN` เท่านั้น):
- **รายวัน (`08:00 น. ICT`):** `3doctor-sync.timer` → `--module ALL` (4 โมดูล + เปลี่ยนปีงบประมาณอัตโนมัติ 1 ต.ค. + บันทึก `unit_progress_snapshots` รายวัน)
- **รายสัปดาห์ (`วันอาทิตย์ 03:00 น. ICT`):** `3doctor-personal-sync.timer` → `--module PERSONAL --detail-limit 17000 --refresh-older-than-days 13` (รีเฟรชครบทุกคนทุก 2 สัปดาห์)

Timers รันจาก sync checkout แยกที่มีเฉพาะ `main` ลองซ้ำเองเมื่อล้มเหลว และแจ้งเตือนบนหน้าจอเมื่อลองครบแล้ว (`scripts/systemd/`)

ดูรายละเอียดเต็มที่ [docs/deployment.md](docs/deployment.md)

## 📁 Project Structure

```text
3doctor-dashboard/
├── .dev.vars.example        ← ตัวอย่างตัวแปร Worker Secrets สำหรับ dev ในเครื่อง (ห้าม commit .dev.vars)
├── .github/workflows/       ← quality-only CI + dependency audit workflows, issue/PR templates
├── .nvmrc                   ← Node.js 26 pin
├── AGENTS.md                ← Canonical Project Rules SSOT
├── CLAUDE.md                ← single-line Claude Code adapter (@AGENTS.md)
├── PRODUCT.md               ← As-Is Product Truth (v6.x)
├── DESIGN.md                ← As-Is Design System Snapshot
├── GLOSSARY.md              ← Canonical Domain Glossary & 18-Table D1 Mapping
├── wrangler.jsonc           ← Single Worker + Static Assets + D1 config (local / staging / production)
├── package.json             ← pnpm 12 scripts (`pnpm verify`, `pnpm deploy:staging`, `pnpm deploy:production`)
├── migrations/              ← Ordered Cloudflare D1 SQL migrations (`0001_init.sql` – `0016_volunteer_item_first_done.sql`)
├── scripts/                 ← Operational & verification scripts
│   ├── deploy-worker.mjs    ← Fail-closed staging/production deploy guard
│   ├── deployment-preflight.mjs
│   ├── systemd/             ← Daily/weekly sync timers, retry & failure-alert units
│   ├── th-sync-runner.mjs   ← Headless Thailand auto-sync & PERSONAL backfill runner
│   ├── verify-governance.mjs ← Governance + PDPA/synthetic data verifier
│   ├── import-legacy-sheets.mjs
│   ├── seed-song-areas-from-thaiphc.mjs
│   ├── test-session.mjs     ← Test Sessions for local & Staging without Google login (ADR-0015)
│   ├── audit-dependencies.mjs ← Online vulnerability audit (CI, not part of pnpm verify)
│   └── rollout-wizard.sh
├── src/
│   ├── client/              ← React 19 + Vite 8 + Tailwind v4 + shadcn/ui + TanStack Query v5 + Recharts 3
│   │   ├── components/      ← layout/header, ui primitives, Terminal
│   │   ├── features/        ← overview/, ncds/, carb/, elderly/, personal/, admin/, sync/, auth/
│   │   ├── hooks/           ← use-auth, use-media-query, use-animated-logs
│   │   ├── lib/             ← api client, auth, sync-client, unit formatters
│   │   └── pages/           ← dashboard, personal, admin, sync-console, login, auth-callback, 404
│   ├── worker/              ← Hono 5 + Zod v4 JSON API (`/api/*`)
│   │   ├── routes/          ← auth, dashboard, ncds, carb, elderly, personal, admin, sync, health
│   │   ├── repositories/    ← Parameterized D1 SQL queries & snapshot writers
│   │   ├── services/        ← MOPH CI4 session/proxy, personal parser, unit resolution
│   │   ├── middleware/      ← OAuth session, 4-tier RBAC, CSRF, security headers
│   │   └── lib/             ← AES-256-GCM / HMAC crypto, audit helpers
│   └── shared/              ← Isomorphic schemas, RBAC, PDPA masking, budget-year, Excel/Personal parsers
├── docs/
│   ├── USER_GUIDE.md, ADMIN_GUIDE.md, deployment.md, MANUAL_TEST_PLAN.md
│   ├── agent-workflow.md
│   ├── adr/                 ← Architecture Decision Records (`0001`–`0030`)
│   ├── agents/              ← issue-tracker, triage-labels, domain metadata
│   └── archive/             ← legacy-index.html + historical v4.x–v5.x plans
└── README.md
```

## 🧪 Tests & Offline Verification Gate

Runtime กำหนดไว้ที่ **Node.js 26** (`.nvmrc`) และ **pnpm 12** (`packageManager`)

```bash
# 1. ติดตั้ง dependencies (online — รันเมื่อ setup หรือ pnpm-lock.yaml เปลี่ยน)
pnpm install --frozen-lockfile

# 2. Unified offline verification gate (ไม่ใช้ internet และไม่ใช้ Cloudflare credentials)
pnpm verify

# 3. Secret scans (ต้องได้ 0 leaks)
gitleaks dir . --redact=100
gitleaks git . --redact=100
```

`pnpm verify` ทำงานครบ 6 ขั้นตอน:
- `pnpm verify:governance` — ตรวจ governance hygiene (`CLAUDE.md`, zero bundled skills/hooks/MCP, untracked `.dev.vars`, `.impeccable/` ignore, `wrangler.jsonc` invariants, quality-only CI) + PDPA/synthetic data/D1 schema compliance (`pnpm verify:pdpa`)
- `pnpm typecheck` — `tsc --noEmit` ครบทั้ง `tsconfig.client.json`, `tsconfig.worker.json`, และ `tsconfig.node.json`
- `pnpm lint` — ESLint 10 + import guardrails (ห้าม Worker import SheetJS/React)
- `pnpm format:check` — Prettier formatting check
- `pnpm test` — `pnpm test:client` (JSDOM + RTL + shared/script suites) และ `pnpm test:worker` (`@cloudflare/vitest-plugin` Miniflare + D1 integration suites บน real SQLite migrations)
- `pnpm build` — Offline Vite 8 dual build (Worker bundle + code-split Client SPA)

## 📐 Architecture Decision Records (ADRs)

- [ADR-0001](docs/adr/0001-react-cloudflare-frontend-and-gas-sheets-backend.md) — Decoupled Frontend/GAS Architecture (Legacy v5.x)
- [ADR-0002](docs/adr/0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md) — OAuth 2.0 + PKCE, RBAC, Access Scoping & PDPA Masking
- [ADR-0003](docs/adr/0003-offline-verification-gate-and-gas-testing-seams.md) — Offline Verification Gate & Testing Seams
- [ADR-0004](docs/adr/0004-global-first-multi-agent-and-frontend-design-baseline.md) — Global-First Multi-Agent Governance Baseline
- [ADR-0005](docs/adr/0005-governance-isolation-and-deployment-guards.md) — Governance Isolation & Fail-Closed Deployment Guards
- [ADR-0006](docs/adr/0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md) — Multi-Year Fiscal Year Partitioning & CI4 Sync
- [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md) — Single Cloudflare Worker + Static Assets + Cloudflare D1 Migration
- [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md) — Personal Registry (`/personal`) & Four-Tier RBAC
- [ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md) — Admin Portal (`/admin`), Song District Area Master Data & Service-Unit Scoping
- [ADR-0010](docs/adr/0010-dashboard-unit-analytics-and-executive-overview.md) — Dashboard Service-Unit Analytics, Cascading Filters & Executive Overview
- [ADR-0011](docs/adr/0011-lazy-elderly-wait-action-plan-and-paid-read-indexes.md) — Lazy Elderly Wait Pagination, Village/อสม. Action Plan & Paid D1 Read Indexes
- [ADR-0012](docs/adr/0012-yoy-comparison-and-unit-progress-snapshots.md) — YoY Comparison & Daily Unit Progress Snapshots
- [ADR-0013](docs/adr/0013-personal-analytics-and-elderly-unit-resolution.md) — Personal Registry Vulnerable-Group Analytics & Elderly Unit-Resolution Boost
- [ADR-0014](docs/adr/0014-url-state-and-return-to-link.md) — Dashboard URL State & Return-to-Link After Login
- [ADR-0015](docs/adr/0015-operator-issued-test-sessions.md) — Operator-Issued Test Sessions for Local and Staging
- [ADR-0016](docs/adr/0016-pace-concept-and-visual-language.md) — Pace Against the Fiscal Year and the New Visual Language
- [ADR-0017](docs/adr/0017-volunteer-care-counts-on-the-ncds-tab.md) — Aggregate Volunteer-Care Counts on the NCDs Tab
- [ADR-0018](docs/adr/0018-carb-tab-figures.md) — Registry Counts, Population Base and Year-on-Year Matching on the นับคาร์บ Tab
- [ADR-0019](docs/adr/0019-unit-users-read-names-of-their-own-unit.md) — Unit Users Read the Names of Their Own Service Unit
- [ADR-0020](docs/adr/0020-elderly-tab-definitions-and-person-level-registry-use.md) — Definitions and Person-Level Registry Use on the Elderly Screening Tab
- [ADR-0021](docs/adr/0021-registry-analytics-definitions.md) — Definitions for the Registry Analytics on `/personal`
- [ADR-0022](docs/adr/0022-weekly-registry-snapshots.md) — Weekly Registry Snapshots per Service Unit
- [ADR-0023](docs/adr/0023-source-data-is-read-only-and-unit-scope-of-screening-results.md) — Source Data Is Read-Only, and Unit Scope of Screening Results

## 🏷️ Release Milestones

- ✅ **v5.x (`gas-deployed/v5.7.0`)** — OAuth PKCE, React mobile responsive UI, Multi-year fiscal year partitioning & CI4 sync (archived baseline)
- ✅ **v6.0 (Phase 1)** — Single Cloudflare Worker + Static Assets + D1 migration, Hybrid `colo: "BKK"` sync, `PERSONAL` registry + 4-Tier RBAC + AES-256-GCM + encrypted `moph_upstream_session` cache
- ✅ **v6.x (Phase 2)** — `/admin` Portal, Song District 8 ตำบล / 85 หมู่บ้าน master data & Service-Unit Scoping
- ✅ **v6.x (Phase 3)** — `ภาพรวม` Executive Overview tab, cascading `ตำบล` + `หน่วยบริการ` filters & per-unit analytics heatmaps
- ✅ **v6.x (Phase 4A–4C)** — Paid D1 read indexes, Lazy Elderly Wait & Village/อสม. Action Plan, opt-in YoY comparison + Daily Progress Snapshots, `/personal` Vulnerable-Group & 3-Doctor Analytics tab + `elderly_ok` Tier 2.5 unit-resolution boost
- ✅ **v6.x (Ops Hardening)** — Fail-closed `pnpm deploy:staging` / `pnpm deploy:production` deploy guard scripts & weekly `PERSONAL` incremental refresh systemd timer
