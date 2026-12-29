# 🧪 Manual + Automated Test Plan — 3Doctor Dashboard (v6.x)

> **Last updated:** 2026-12-23 (Synced with v6.x Cloudflare Workers + Static Assets + D1 Paid Plan, **19 tables**, [ADR-0007](adr/0007-cloudflare-workers-d1-single-worker-migration.md) – [ADR-0013](adr/0013-personal-analytics-and-elderly-unit-resolution.md))
> **Legacy Rollback Baseline:** GAS `@160` (`gas-deployed/v5.7.0`) + `https://3doctor-dashboard.pages.dev`

---

## 📋 Test Categories

| Category | When | How |
| --- | --- | --- |
| **Offline Verification Gate** | Every PR / commit / pre-deploy | `pnpm verify` + `gitleaks dir . --redact=100` |
| **Client, Shared & Script Vitest Suite** | Every PR / client, shared, or script change | `pnpm test:client` (JSDOM + RTL + shared domain + CLI runner/importer/deploy-guard tests) |
| **Worker + Miniflare D1 Integration Suite** | Every PR / worker or SQL change | `pnpm test:worker` (`@cloudflare/vitest-plugin`, real local SQLite D1 migrations `0001`–`0016`) |
| **Deployment Preflight & Guard Dry-Run** | Before any Staging/Prod deploy | `node scripts/deploy-worker.mjs staging --dry-run` / `production --dry-run` |
| **Offline Browser QA (Desktop + Mobile)** | After UI/client changes (Tier 2/3) | `playwright-cli` against local `pnpm dev` + seeded local Miniflare D1 (`pnpm db:prepare:local`) and `pnpm test-session` |
| **Live Staging / Production Verification** | Human-authorized rollout only | Live `colo: "BKK"` health check, Google OAuth PKCE, 4-Tier RBAC, Service-Unit Scoping, `/admin`, `/personal`, `/sync`, & `scripts/th-sync-runner.mjs` |

---

## 🤖 Unified Offline Verification Gate (`pnpm verify`)

รันแบบ **100% offline** (แยกขั้น `pnpm install --frozen-lockfile` ออกจาก `pnpm verify`, ไม่ใช้ Cloudflare credentials, OAuth secrets หรือข้อมูลจริง):

```bash
# 1. Dependency installation (online, once or when pnpm-lock.yaml changes)
pnpm install --frozen-lockfile

# 2. Unified offline verification gate
pnpm verify

# 3. Separate secret scans (must report 0 leaks)
gitleaks dir . --redact=100
gitleaks git . --redact=100
```

| Step in `pnpm verify` | What it verifies |
| --- | --- |
| `pnpm verify:governance` | Phase 1 Governance hygiene (`CLAUDE.md === @AGENTS.md`, zero bundled skills/hooks/MCP, untracked `.dev.vars`, `.impeccable/` ignore, `.nvmrc=26`, `wrangler.jsonc` local dummy ID & `assets.run_worker_first: ["/api/*"]`, quality-only CI `permissions: contents: read`) + Phase 2 PDPA / synthetic fixture / D1 zero-plaintext-CID schema compliance (`pnpm verify:pdpa`) |
| `pnpm typecheck` | Strict TypeScript (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`) across `tsconfig.client.json`, `tsconfig.worker.json`, and `tsconfig.node.json` |
| `pnpm lint` | ESLint 10 + React 19 hooks rules + `no-restricted-imports` guardrails preventing Worker/shared modules from pulling SheetJS (`xlsx`) or React |
| `pnpm format:check` | Prettier code style compliance |
| `pnpm test:client` | Client SPA suites (`App`, `dashboard-page`, `personal-page`, `admin-page`, `sync-console-page`, `overview`, `ncds`, `carb`, `elderly`, `api`, `auth`, `sync-client`), shared domain suites (`auth`, `budget-year`, `pdpa`, `excel-parser`, `personal-parser`, Zod v4 `schemas`), and CLI script suites (`deployment-preflight`, `deploy-worker`, `th-sync-runner`, `systemd-units`, `import-legacy-sheets`) |
| `pnpm test:worker` | Real Miniflare + D1 (`migrations/0001_init.sql` – `0016_volunteer_item_first_done.sql`) integration tests covering `/api/health`, Google OAuth PKCE + HttpOnly cookies + instant revocation + CSRF, 4-Tier RBAC, Service-Unit Scoping + name visibility, Executive Overview + YoY + Daily Snapshots, Lazy Elderly Wait & Action Plan, `/personal` list/detail/figures + AES-256-GCM/HMAC + the unit of screened rows (ADR-0023), `/admin` accounts + read-only areas, and Worker Sync Proxy + `moph_upstream_session` cache + atomic ingest/abort |
| `pnpm build` | Dual Vite 8 production build (`dist/3doctor_dashboard_local/` Worker bundle without SheetJS + code-split `dist/client/` SPA chunks with lazy SheetJS & lazy charts) |

---

## 👤 Offline & Live Browser UI Verification (`playwright-cli`)

### Prerequisites (Local Synthetic Miniflare D1)

```bash
pnpm db:prepare:local   # migrations + synthetic rows; safe to run again
pnpm dev --host 127.0.0.1 --port 5173

# Sign in as any role without Google (ADR-0015); prints the path of a browser-state file
pnpm test-session create --env local --role SUPER_ADMIN
playwright-cli open about:blank
playwright-cli state-load <printed-path>
playwright-cli goto http://127.0.0.1:5173/

pnpm test-session revoke --env local
```

Opening one person's details in `/personal` also needs a `PERSONAL_PII_KEY` in `.dev.vars`; without it the API returns `503`.

### A — Authentication, 4-Tier RBAC & Dashboard (`/login`, `/auth/callback`, `/`)

| ID | Test | Steps | Expected |
| --- | --- | --- | --- |
| A1 | Unauthenticated redirect | Open `/` without session cookie | Redirects cleanly to `/login` in ready state; zero unexpected console errors |
| A2 | `ภาพรวม` + ปีก่อน + ผลงานตามช่วงเวลา | Login as `SUPER_ADMIN` or `ADMIN`, open `/` | The header states the elapsed days and which jobs are behind, or that all are ahead; the chart shows three bars and a "today" line; `การเริ่มงานของ อสม.` shows two bars whose parts add up to the totals of the tab, lists 8 units and the rest on request, and a row opens the list of อสม. of that unit who have not started screening; the roster lists 17 units without สสอ.สอง; filter chips and sort work; `เทียบกับปีงบประมาณ` adds circle markers; a row opens with talking points, the backlog per village and bars per item, and its buttons lead to the unit's waiting list and to the NCDs and CARB tabs; expanding `ผลงานตามช่วงเวลา` shows work added in the last 7 days, and each period and job changes the headline, the columns and the list of units; Zero-PII Excel export works |
| A2b | `ภาพรวม` ของหน่วยบริการแห่งเดียว ([ADR-0026](adr/0026-overview-of-one-service-unit.md)) | Login as `STAFF` of one unit, open `/`; repeat as `ADMIN` with that unit chosen; repeat with a past fiscal year and with an account without an active unit | `/` opens on `ภาพรวม`; both readers see the same figures: the three jobs, `การเริ่มงานของ อสม.`, the list of its อสม. by name with a village and the three jobs, every village with people waiting, `ผลงานตามช่วงเวลา` and the notes; no list of units, rank, talking points or Excel button; the chips above the list add up to the bar of อสม., and the people waiting on its rows and in the line below it add up to the bar of people waiting; the filter, the search and the pages work; each job of an อสม. names the items not done and the `ขั้นต่อไป` (ADR-0028), says so when everything is done, and says neither for a shared name; an อสม. on one report only reads `ไม่มีชื่อในรายงาน` for the other; an อสม. without a match in the registry has an empty village; the name of an อสม. with people waiting opens as many people as the row says, the page names the อสม., the URL has no name, and Back shows the filter, the search, the page and the place on the page as they were; an อสม. without anyone waiting has no link; `GET /api/dashboard/unit-volunteers` with another unit answers 403, and with none or two answers 400; on Staging report counts only and take no screenshot (ADR-0019); the villages and the people whose village is not known add up to the people waiting; a past year reads `ไม่ได้คัดกรอง`, `ไม่ได้เริ่ม` and `ไม่ได้ทำ`, without a `ขั้นต่อไป`; an account without a unit reads that it has none |
| A3 | `5 บทบาท NCDs` & `นับคาร์บ` | Switch to NCDs & CARB tabs | NCDs: charts and totals only, with no volunteer names and no export; the item bars show the "today" line and last year's marker; selecting a unit in either view fills its card, its villages and its comparisons with the people in care; with an empty registry (Staging) the panels that need it are left out and `วิธีอ่านข้อมูล` says why. CARB: the header shows five stages (four without a year before) and the pace section shows the two items, the population and the daily rates; the section `การนับคาร์บให้ประชาชน` shows totals only; when the registry is empty or matches nobody it leaves out the panels that need it, and `วิธีอ่านข้อมูล` says so; a filter keeps the page while it loads; the distribution section draws one histogram per fiscal year; selecting a unit in either view fills its card and its villages, and stays when the view changes; there are no volunteer names, no table and no export |
| A4 | `คัดกรองผู้สูงอายุ` 3 sections | Open the tab; press a header bar; press Back; pick a unit by mouse and by keyboard in each of the three views; open its waiting list; open `ผลการคัดกรอง` and `รายชื่อและใบงาน` | A header bar opens the list of its group and Back returns; the picked unit stays picked across views and sections; the unit's list holds that unit only; the lists load when opened |
| A4b | `คัดกรองผู้สูงอายุ`, lower sections of `ความคืบหน้า` | Press `ดูรายชื่อ` of each priority group; remove the filter; press Back; press `ดูใบงานของ อสม. ที่ยังไม่เริ่ม`; repeat with one unit selected and with a past fiscal year | The count above the list equals the count on the button; removing the filter shows the whole waiting list; the table ราย อสม. shows only อสม. with nobody screened; a group under 10 people shows its count without a percentage; a past year has no estimate and no "ยัง" |
| A4c | `คัดกรองผู้สูงอายุ`, `ผลการคัดกรอง` | Pick a dimension by mouse and by keyboard; open its list; remove the filter; press Back; press a cell of the table; switch to `รายหน่วยบริการ`; repeat with one unit selected, with a past fiscal year and on a phone | The count above each list equals the count on its button or cell; Back returns to the picked dimension; a cell with nobody at risk is not a button; units under 50 known results are last and uncoloured; no อสม. is named; with one unit on view there is no comparison of units |
| A4d | `คัดกรองผู้สูงอายุ`, `รายชื่อและใบงาน` | In `รายชื่อผู้สูงอายุ` use every filter by keyboard, remove one chip, clear all, search, sort, turn the page and download the list; in `ราย อสม.` filter by state and download a work sheet, also of people without an อสม.; in `รายหมู่บ้าน` press `ดูรายชื่อ` and download a work sheet; open the notes; repeat as `STAFF`, with a past fiscal year and at `390px` | The number of people equals the figure that opened the list and the rows of the Excel file; `หมู่บ้าน` can be chosen only after one unit; the file of the people waiting and the file of the people screened keep the columns of their source lists; a screened person has the `หมู่ที่` of the file, and `บ้านเลขที่` stands on the page only where the source has a number; a year without source rows says `ไม่มีข้อมูล`; search never appears in the URL; an empty list says what to change and a failed download says why; `STAFF` has no choice of units and sees no other unit; cards replace the table on a phone with no sideways scroll; no file has `เลขบัตรประชาชน` |
| A5 | Cascading filters & fiscal year | Switch `เลือกปีงบประมาณ`, select `ตำบล` and `หน่วยบริการ` | The year in the page heading updates; unit options cascade by tambon; `ล้างตัวกรอง` resets cleanly |
| A6 | Service-Unit Scoping & PDPA | Login as `UNIT_ADMIN` / `STAFF` | Sees only assigned service unit(s) (`unit_code`), names of people and อสม. of that unit shown in full, no row of another unit, `/personal`, `/admin`, and `/sync` return `403` / redirect to `/` |
| A7 | Logout | Click `ออกจากระบบ` | Calls `POST /api/auth/logout`, clears `HttpOnly` cookie + TanStack Query cache, navigates to `/login`; the next login opens `/`, not the previous page |
| A8 | View Link & return after login ([ADR-0014](adr/0014-url-state-and-return-to-link.md)) | Set year, tab, units and comparison, copy the URL, open it signed out, then login; press Back after a tab change and a drill-down | Same view after login; refresh keeps it; Back undoes a tab change or a whole drill-down in one step |
| A9 | View Link with a narrower scope | Open another unit's link as `UNIT_ADMIN` / `STAFF` | Own data only, the generic notice is shown, rejected values disappear from the URL |

### B — Personal Registry (`/personal`, `SUPER_ADMIN` & `ADMIN` only)

| ID | Test | Steps | Expected |
| --- | --- | --- | --- |
| B1 | Role gate | Open `/personal` as `UNIT_ADMIN` / `STAFF` vs `ADMIN` / `SUPER_ADMIN` | Non-district roles redirected to `/` (`403`); district roles access read-only `/personal` |
| B2 | `ทะเบียนรายชื่อ` & Detail Modal | Choose a unit and then a village, tick a check box, choose a disease under `ตัวกรองเพิ่มเติม`, turn the page and change a filter; search for an exact 13-digit CID; press `ล้างตัวกรอง`; download the Excel summary; open a detail, switch to another window and back | The sentence above the list names every filter, also the hidden one; a new filter starts from page 1; the table displays `cid_masked` only; the file holds totals per unit and village only; the detail decrypts the full CID read-only and writes exactly one `VIEW_PERSONAL_DETAIL` (`personal_id` only) to `audit_log`; the search text never appears in the page URL; no horizontal scroll at `390px` |
| B3 | `กลุ่มเปราะบาง` | Open `/personal`; press each button with a number of people, a unit bar and then a village bar, for all four groups; open `ตารางสรุป` per unit and per tambon and download the Excel file | Each list holds as many people as the number pressed; Back returns to the figures; the file holds totals only; no horizontal scroll at `390px` |
| B4 | `ประชากรในทะเบียน` | Open the tab; compare the figures of a unit with the list filtered by that unit; press `ยังไม่ได้จัดกลุ่ม … คน` | Lazy-fetches `/api/personal/population`; the list holds as many people as the button says; Back returns to the tab; the data notes state the age formula; no horizontal scroll at `390px` |
| B5 | `3 หมอและ อสม.` | Open the tab; press a cell of the heatmap; press `รายชื่อ อสม.`, choose a unit and a load, go to page 2, press `ดูรายชื่อ` of an อสม.; press Back | Lazy-fetches `/api/personal/doctors`, and `/volunteers` only for the list; every list holds as many people as the cell or the row says; the URL has a `volunteer` key and never a name; Back returns to the same page of the list of อสม.; no horizontal scroll at `390px` |
| B6 | `ความครบถ้วน` | Open the tab; press an underlined cell of each of the first five columns; press Back; open an old link with `tab=analytics` | Lazy-fetches `/api/personal/completeness`; each list holds as many people as the cell says; the cells for อสค. and disease are not underlined and take no focus; no text calls recorded disease a number of patients; the old link opens `กลุ่มเปราะบาง`; no horizontal scroll at `390px` |

### C — Admin Portal (`/admin`, `SUPER_ADMIN` only)

| ID | Test | Steps | Expected |
| --- | --- | --- | --- |
| C1 | Role gate | Open `/admin` as `ADMIN` / `UNIT_ADMIN` / `STAFF` | Redirected to `/`; `/api/admin/*` returns `403` |
| C2 | Users & Instant Revocation | Add an account for a unit by keyboard only, edit it, then switch it off; open the own account | สสอ.สอง is not among the units; the list says what the account sees; the switched-off user's next request returns `401`; the form says why the own role and state cannot change |
| C3 | Units, Villages & Audit Log | Open `หน่วยบริการ`, search for a village, then inspect `บันทึกการใช้งาน` | Units and villages match thaiphc, without สสอ.สอง and without any control that changes them; the audit log shows account changes without PII |

### D — Sync Console (`/sync`, `SUPER_ADMIN` only) & Deploy Guard

| ID | Test | Steps | Expected |
| --- | --- | --- | --- |
| D1 | Full Sync, Session Reuse & `X-CF-Colo` | Press `ทุกงาน` or `5 บทบาท NCDs` on `/sync` | Reuses encrypted `moph_upstream_session` (`colo=BKK` / `local`), cuts any full national ID and shows how many cells were cut, commits atomically, captures daily `unit_progress_snapshots` |
| D2 | Content-hash skip & failure rollback | Re-sync unchanged dataset; inject chunk error | Unchanged skips via `/api/sync/touch` (no report row is written again); mid-sync error calls `/api/sync/abort` preserving prior committed data; a file with fewer than half of the rows in use is refused (`ROWS_DROPPED`), and so is one without a column that figures use (`COLUMNS_MISSING`); another new or missing column is named in the card of its dataset |
| D3 | Fail-closed deploy guard dry-run | Run `node scripts/deploy-worker.mjs staging --dry-run` & `production --dry-run` | Verifies `.wrangler/deploy/config.json` target (`3doctor-staging` / `3doctor` + real D1 IDs) and blocks local/mismatched builds |

### E — Mobile Responsive (`390×844` / `375×667`) & Desktop (`1440×900`)

| ID | Test | Steps | Expected |
| --- | --- | --- | --- |
| E1 | Zero horizontal overflow | Open `/`, `/personal`, `/admin`, `/sync`, `/login` at `390×844` | `documentElement.scrollWidth <= window.innerWidth` on every route |
| E2 | Card lists & sticky columns | Check the lists (`ListTable`) of Admin, Personal and Elderly, and the wide tables, at `390×844` | Stacked cards render cleanly; narrow tables keep sticky name column |
| E3 | Touch targets & iOS zoom | Inspect native `<select>`, inputs, filter pills, and chart heights | `h-10 sm:h-9 text-base sm:text-sm`, `min-h-10` pills, `useIsMobile()` adaptive chart heights |

---

## 🎯 Live Staging / Production Checklist (Authorized Rollout Only)

1. `curl -fsS https://<worker-domain>/api/health` → confirm `{"ok":true,"env":"<env>","database":"connected","colo":"BKK"}`.
2. Verify all 4 RBAC roles (`SUPER_ADMIN`, `ADMIN`, `UNIT_ADMIN`, `STAFF`), instant revocation (`users.active = 0` → immediate `401`), and that D1 refuses a full `เลขบัตรประชาชน` in both elderly tables (the answer must name `elderly_wait_records` and `elderly_ok_records`):
   ```bash
   pnpm exec wrangler d1 execute DB --remote --env <env> \
     --command "SELECT name FROM sqlite_master WHERE type = 'table' AND instr(sql, 'no_full_national_id') > 0;"
   ```
3. Verify Thailand systemd timers (`systemctl --user list-timers '3doctor*'`) show both `3doctor-sync.timer` (daily `08:00 ICT`) and `3doctor-personal-sync.timer` (weekly Sunday `03:00 ICT`) active, `loginctl show-user "$USER" -p Linger` shows `Linger=yes`, and `git -C ~/.local/share/3doctor-sync/app status` shows a clean `main`.

---

## 📚 Related Docs

- [docs/deployment.md](deployment.md) — Cloudflare D1 provisioning, secrets, migrations, deploy guard & systemd timers
- [scripts/rollout-wizard.sh](../scripts/rollout-wizard.sh) — Interactive Rollout Wizard
- [docs/ADMIN_GUIDE.md](ADMIN_GUIDE.md) & [docs/USER_GUIDE.md](USER_GUIDE.md) — Operational manuals
- [AGENTS.md](../AGENTS.md) & [docs/agent-workflow.md](agent-workflow.md) — Governance guardrails & browser QA boundaries
- [PRODUCT.md](../PRODUCT.md) | [DESIGN.md](../DESIGN.md) | [GLOSSARY.md](../GLOSSARY.md) | [docs/adr/](adr/)
