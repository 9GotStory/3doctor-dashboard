# Domain Glossary — 3Doctor Dashboard (สสอ.สอง)

Canonical domain vocabulary and D1 Entity mapping for **`9GotStory/3doctor-dashboard`** (สำนักงานสาธารณสุขอำเภอสอง, อำเภอสอง จังหวัดแพร่). Extracted strictly from the live v6.x codebase (`src/client/`, `src/worker/`, `src/shared/`, `migrations/`) as an **As-Is** single-context glossary.

Use the exact terms below in specs, issues, ADRs, tests, and code reviews, and avoid synonyms listed under **_Avoid_**. See [docs/agents/domain.md](docs/agents/domain.md) for usage rules.

---

## Core Domain Terms

### Organization & Service Units

- **สสอ.** *(สำนักงานสาธารณสุขอำเภอ — District Public Health Office)*
  District-level health administration office. In this project, specifically **สสอ.สอง** (อำเภอสอง จังหวัดแพร่, province code `54-แพร่`, district code `5406-สอง`). District staff operate with `SUPER_ADMIN` or `ADMIN` access (see [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md)). It organises and monitors the work, so it is never listed as a service unit on `/` ([ADR-0016](docs/adr/0016-pace-concept-and-visual-language.md)). Formatted as `สสอ.` by `formatUnitName()` (`src/client/lib/unit.ts`).
  - _Avoid_: `DHO`, `district office`, `HQ` (when naming Thai organizational units in user-facing or domain contexts).

- **รพ.สต.** *(โรงพยาบาลส่งเสริมสุขภาพตำบล — Subdistrict Health Promoting Hospital)*
  Primary care service unit operating within Song District (18 active facilities registered in `units` with canonical `hospcode9` and `villages` assignments). Unit heads (`UNIT_ADMIN`) and staff (`STAFF`) view records strictly scoped to their assigned service unit(s). Formatted as `รพ.สต.` by `formatUnitName()`.
  - _Avoid_: `clinic`, `PCU`, `subdistrict hospital`, `branch` (use `รพ.สต.` or "service unit" / `หน่วยบริการ`).

- **สสช.** *(สถานบริการสาธารณสุขชุมชน — Community Health Center)*
  Community-level health service unit appearing in the `สังกัดหน่วยบริการ` column of 3doctor exports alongside `รพ.สต.` and `โรงพยาบาลสอง` (shortened to `รพ.สอง`). Formatted as `สสช.` by `formatUnitName()`.
  - _Avoid_: `health post`, `community clinic` (use `สสช.`).

- **อสม.** *(อาสาสมัครสาธารณสุขประจำหมู่บ้าน — Village Health Volunteer)*
  Community health volunteer tracked as the primary row entity in `ncds_records` and `carb_records`, referenced as the responsible screener/caretaker (`อสม.รับผิดชอบ`, `ผู้คัดกรอง`) in elderly screening records, and recorded as `หมอคนที่ 1 (อสม.)` (`doctor1_name`) in `personal_records`.
  - _Avoid_: `VHV` (in Thai UI copy), `agent`, `member`, `worker`.

- **ตำบล** *(Subdistrict)*
  Native Thai administrative subdistrict column (`ตำบล`) present across all four per-year 3doctor export datasets (`ncds_records`, `carb_records`, `elderly_wait_records`, `elderly_ok_records`) and normalized in `subdistricts` (8 canonical Song District subdistricts `540601`–`540608`). Drives cascading global filtering (`TambonMultiSelect` + `UnitMultiSelect`), while row-level access scoping for `UNIT_ADMIN`/`STAFF` is enforced by **Service-Unit Scoping** ([ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md)).
  - _Avoid_: `zone`, `area`, `sub-area`.

---

### Fiscal Year & Multi-Year Partitioning

- **ปีงบประมาณ (`budgetYear` / Thai Fiscal Year)**
  Thailand's public-sector Buddhist Era (`พ.ศ.`) fiscal year running **October 1 – September 30** in `Asia/Bangkok` (fixed UTC+7, no DST). Computed purely by `getCurrentBudgetYear(now)` in `src/shared/budget-year.ts` (e.g., `2026-09-30 23:59:59 ICT` → `"2569"`, `2026-10-01 00:00:00 ICT` → `"2570"`).
  - **Strict Validation (`normalizeBudgetYear()`):** Accepts only 4-digit integers in `2565..2650` (`MIN_BUDGET_YEAR`..`MAX_BUDGET_YEAR`) and fails closed (`null`) on malformed or injection inputs.
  - **Permanent Multi-Year Retention ([ADR-0006](docs/adr/0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md) / [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md)):** Every dataset table partitions rows by `(budget_year, sync_run_id)` with `sync_meta (budget_year, module_key)` pointing to `active_run_id`. All synced fiscal years (`2568`, `2569`, `2570`, …) are retained permanently to power multi-year viewing and YoY comparisons ([ADR-0012](docs/adr/0012-yoy-comparison-and-unit-progress-snapshots.md)).
  - **Year Discovery & Defaults (`GET /api/budget-years`):** Returns `{ currentBudgetYear, defaultBudgetYear, availableYears, syncedYears }` sorted descending. Dashboard defaults to `defaultBudgetYear` (`currentBudgetYear` once synced, otherwise newest synced year); Sync Console defaults to `currentBudgetYear` and includes up to 2 prior backfill years (`SYNC_BACKFILL_YEARS = 2`).
  - _Avoid_: hardcoding `2569`, calendar year (`ค.ศ.` / Jan–Dec), `fiscal_year` (the canonical API/code parameter name is `budgetYear`), or auto-deleting historical fiscal years.

---

### Dashboard Modules & Clinical Concepts

- **ภาพรวม (`Executive Overview` — [ADR-0010](docs/adr/0010-dashboard-unit-analytics-and-executive-overview.md), [ADR-0012](docs/adr/0012-yoy-comparison-and-unit-progress-snapshots.md))**
  Default dashboard tab for every reader, backed by pure-SQL `GET /api/dashboard/overview` (pace header, 17-unit roster, drill-down, Zero-PII aggregate Excel export; [ADR-0016](docs/adr/0016-pace-concept-and-visual-language.md)), **Jobs started per อสม.** (`การเริ่มงานของ อสม.`; `GET /api/dashboard/volunteers-started`, [ADR-0025](docs/adr/0025-jobs-started-per-volunteer-on-the-overview-tab.md)), opt-in marker for the result of an earlier year (`เทียบกับปีงบประมาณ`), and lazy collapsible **Work by Period** (`ผลงานตามช่วงเวลา`: work added in 7, 30 or 90 days or the whole year, and the units without added work; `GET /api/dashboard/trends`, `unit_progress_snapshots`, [ADR-0024](docs/adr/0024-work-by-period-and-shrunken-source-files.md)).

- **ภาพรวมอำเภอ / ภาพรวมของหน่วยบริการ** *([ADR-0026](docs/adr/0026-overview-of-one-service-unit.md))*
  Two forms of the `ภาพรวม` tab. **ภาพรวมอำเภอ** compares several service units. **ภาพรวมของหน่วยบริการ** shows one service unit, with a list of its อสม. by name and the three jobs of each side by side, the items not done and the **ขั้นต่อไป** (`GET /api/dashboard/unit-volunteers`). The number of units on view decides which form shows, not the role of the reader.
  - _Avoid_: `ภาพรวมหน่วยบริการ` for either form, because it reads as one unit but compares them all.

- **รูปแบบภาพรวม / รูปแบบเฉพาะเจาะจง (`Overview form` / `Specific form` — [ADR-0028](docs/adr/0028-two-forms-of-every-report-tab.md))**
  Two forms of every report tab. The **รูปแบบภาพรวม** shows several service units side by side. The **รูปแบบเฉพาะเจาะจง** shows one service unit: it names its อสม. and people, says what each has not done yet, and gives the **ขั้นต่อไป**. The number of units on view decides which form shows, not the role of the reader. Both are words for documents; a page never shows the name of a form.
  - _Avoid_: `ภาพรวม` alone for the form, because it is the name of a tab, which has both forms.

- **5 บทบาท NCDs** *(NCDs Module — ต่อสู้โรค NCDs)*
  Dashboard module (`NCDS`, table `ncds_records`, endpoint `GET /api/ncds`, upstream export `export-osm-ncds` with dynamic `report_budget=<budgetYear>`) tracking non-communicable disease volunteer activities across **6 status columns** per อสม. (`NCDS_STATUS_COLUMNS` in `src/shared/ncds-stage.ts`; short names in `NCDS_ITEM_LABELS`):
  1. `สถานะการคัดกรองตนเอง` (`คัดกรองตนเอง` — self-screening)
  2. `สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป` (`คัดกรองประชาชน` — screening citizens aged 35+)
  3. `สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ` (`ให้คำแนะนำ` — 3อ 2ส behavioral guidance)
  4. `สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)` (`สร้าง อสค.` — Family Health Volunteer setup)
  5. `สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่` (`เยี่ยมบ้าน` — home visits with staff)
  6. `สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน` (`ร่วมรณรงค์` — community campaign participation)
  A status value is treated as complete (`isStatusDone`) when it starts with `ดำเนินการสำเร็จ` (including `(N คน)` counts) or equals `ผ่าน` / `done` / `true` / `1`.
  - _Avoid_: `NCD` (singular, when referring to the `NCDS` module), `chronic disease module`, assuming only 5 columns exist (self-screening + 5 roles = 6 tracked columns), or hardcoding `report_budget=2569`.

- **นับคาร์บ (CARB)** *(ชวนนับคาร์บ — Carbohydrate Counting Module)*
  Dashboard module (`CARB`, table `carb_records`, endpoint `GET /api/carb/summary`, upstream export `export-carb-health` with dynamic `report_budget=<budgetYear>`) tracking carbohydrate-counting health promotion activities across **2 status columns** per อสม. (`CARB_STATUS_COLUMNS` in `src/shared/carb-stage.ts`):
  1. `สถานะนับคาร์บตนเอง` (`นับคาร์บตนเอง` — self carb counting)
  2. `สถานะนับคาร์บประชาชน` (`นับคาร์บประชาชน` — helping citizens count carbs)
  - _Avoid_: `nutrition`, `diet`, `keto`, `carb tracker`, omitting `report_budget` on export.

- **คัดกรองผู้สูงอายุ 9 ด้าน** *(Elderly 9-Dimension Screening Module — [ADR-0011](docs/adr/0011-lazy-elderly-wait-action-plan-and-paid-read-indexes.md))*
  Dashboard module (`ELDERLY`, split into `elderly_wait_records` via `export-elderly-wait` and `elderly_ok_records` via `export-elderly-success` with dynamic `bgYear=<budgetYear>`). Served via these endpoints:
  - `GET /api/elderly` — lightweight SQL overview (`wait.records: []`, `screened.summary` with `normal`, `risk`, per-`tambons`, per-`units`, and 9-dimension `dimCounts`).
  - `GET /api/elderly/summary` — counts for the area, each service unit and each village: result groups, อสม. by state, comparison with the year before, age bands, priority groups, registry groups, trend and defects of the lists ([ADR-0020](docs/adr/0020-elderly-tab-definitions-and-person-level-registry-use.md)). Never a name.
  - `GET /api/elderly/volunteers` — one entry per อสม.: main village, people screened, waiting and in a priority group, and state; also the people waiting whose row names no อสม. or has no service unit.
  - `GET /api/elderly/results` — counts for the area and each service unit: people at risk per dimension, number of dimensions at risk, detail per dimension (sex, age band, dimensions found together, change since the year before) and the shares that อสม. recorded as at risk. Never a name.
  - `GET /api/elderly/screeners` (no page) — อสม. ที่บันทึกผลเหมือนกันทุกคน, 50 a page, by service unit and result.
  - `GET /api/elderly/people` — the screened and the waiting list in one, 50 a page, with the village, the house number of screened people, the results of the nine dimensions, last year's result and the dependency group; filters by group, village, dimension, priority group, one อสม. (`screenerHash`; every spelling of the name in the service unit, with or without a prefix) and search. `/api/elderly/people/export` returns the whole filtered list for the Excel file.
  - `GET /api/elderly/action-plan` (no page since #107) — lazy pure-SQL village backlog and responsible-volunteer (`อสม.รับผิดชอบ`) breakdown with keyed HMAC-SHA-256 `screenerHash` tokens that keep names out of URLs.
  - `GET /api/elderly/wait` — lazy server-paginated (`50`/page) waiting list with village, `screenerHash`, search, and sort filters; the work sheets use it.
  - `GET /api/elderly/screened` (no page since #107) — lazy server-paginated (`50`/page) screened list with `ปกติ`/`เสี่ยง` filter and Buddhist Era (`พ.ศ.`) birth year conversion (`formatBirthYear()`).
  - _Avoid_: `senior module`, `geriatric`, `10 dimensions`, hardcoding `bgYear=2569`, or returning unpaginated `elderly_wait_records` / `elderly_ok_records` in `GET /api/elderly`.

---

### Pace & Thai UI Copy ([ADR-0016](docs/adr/0016-pace-concept-and-visual-language.md))

- **ถ้อยคำบนหน้าเว็บ (`Copy rules`, #162, #170)**
  Short words win. The rules are in DESIGN.md §2.6.
  - Counts of a whole: `935 จาก 1,096 คน`. _Avoid_: `935 คน จาก 1,096 คน`.
  - Not done: `ยังไม่เริ่ม`, and `ไม่ได้เริ่ม` for a year that has ended. _Avoid_: `ยังไม่ได้เริ่ม`, `คนใด`, `ผู้ใด` in labels.
  - Shares: `6.9%` in labels, keys, bars and tables; `ร้อยละ 6.9` inside a sentence.
  - Dates: `ข้อมูลวันที่ 25 ธ.ค. 2569 เวลา 08.04 น.` _Avoid_: `ข้อมูลล่าสุดเมื่อวันที่`.
  - Notes about method and limits: `วิธีอ่านข้อมูล`.
  - One word for one thing: `เข้าสู่ระบบ`, `กลับหน้าแรก`, `ลองใหม่`, `โปรด`, `กราฟ`, `ดาวน์โหลด`, `ซิงก์`, `รอคัดกรอง`. _Avoid_: `ลงชื่อเข้าใช้`, `กลับหน้าหลัก`, `ลองใหม่อีกครั้ง`, `กรุณา`, `แผนภูมิ`, `ส่งออก`, `Sync`, `ยังรอคัดกรอง`.
  - Split by something: `กลุ่มอายุรายหน่วยบริการ`, `ตามเพศ`. `จำแนกตาม` stays in captions for screen readers.
  - Two plain items: `เยี่ยมบ้านและร่วมรณรงค์`. A space goes before `และ` in longer lists and next to Latin letters, digits and abbreviations.
  - A label that ends in a digit never stands next to a count. _Avoid_: `ขาดหมอคนที่ 2 1 คน`.
  - No code names on a page: say `ผลการคัดกรองผู้สูงอายุ`, not `ELDERLY_OK`; the name of an event, not `RUN_FETCH`. A code may stay in a `title` or in the sync log when it helps to find a fault.

- **เวลาที่ผ่านไปของปีงบประมาณ (`Elapsed share`)**
  Days from 1 October up to and including today in Asia/Bangkok, divided by the days of that fiscal year (365 or 366). A past fiscal year is fully elapsed.

- **คืบหน้าเร็วกว่า / ช้ากว่าเวลาที่ผ่านไป (`Ahead of / behind pace`)**
  A job whose progress is at or above / below the elapsed share. It is a pacing aid that assumes work is spread evenly over the year.
  - _Avoid_: `ผ่านเกณฑ์`, `ตกเกณฑ์`, `เป้าหมาย`, `target` — no official target exists.

- **รอคัดกรอง (`Waiting`)**
  An elderly person in `elderly_wait_records` who has not been screened this fiscal year.

- **อสม. ที่ยังไม่เริ่ม (`Volunteers not started`)**
  An อสม. with a row in the dataset and no completed item: none of the six NCDs items, or neither of the two นับคาร์บ items.

- **อสม. ที่ยังไม่เริ่มทั้ง 3 งาน (`Started none of the jobs`)**
  An อสม. on the NCDs or the นับคาร์บ report who has completed no item of either and is the screener of nobody this fiscal year ([ADR-0025](docs/adr/0025-jobs-started-per-volunteer-on-the-overview-tab.md)).
  - _Avoid_: `อสม. ที่ไม่ทำงาน`, because staff may have recorded the work.

- **จับคู่ อสม. ไม่ได้ (`Unmatched waiting`)**
  A person waiting whose row names no อสม., a name that is on neither report of the area on view, or a name that two อสม. of one unit share.

- **ขั้นต่อไป (`Next step` — [ADR-0028](docs/adr/0028-two-forms-of-every-report-tab.md))**
  What the data shows that an อสม. still has to do: the first NCDs item not done, in the order of the source; the นับคาร์บ item not done; the people still waiting under their name, with ผู้ที่ควรได้รับการคัดกรองก่อน first. For an อสม. ที่บันทึกผลเหมือนกันทุกคน it is ทบทวนผลร่วมกับ อสม. It states what is missing, never why, and never how to record it in the source system. `findNextSteps()` in `src/shared/next-step.ts` decides for the three jobs on `ภาพรวม`, and the page only puts the answer into words. The priority groups and the review of uniform results come with the คัดกรองผู้สูงอายุ tab.

  | Job | Running year | Ended year |
  | --- | --- | --- |
  | Some items not done | `ยังไม่ได้ทำ เยี่ยมบ้านและร่วมรณรงค์`, `ขั้นต่อไป เยี่ยมบ้าน` | `ไม่ได้ทำ เยี่ยมบ้านและร่วมรณรงค์` |
  | No item done | `ยังไม่ได้ทำทั้ง 6 รายการ`, `ขั้นต่อไป คัดกรองตนเอง` | `ไม่ได้ทำทั้ง 6 รายการ` |
  | Every item done | `ทำครบ 6 รายการ`, `นับครบทั้ง 2 รายการ` | the same |
  | People waiting | `ขั้นต่อไป คัดกรองอีก 12 คน` | `ไม่ได้คัดกรอง 12 คน` |
  | Nobody waiting | `คัดกรองครบแล้ว` | the same |

  Two อสม. of one name have neither. `ไม่มีชื่อในรายงาน` is said of a name that is on only one of the two reports.
  - _Avoid_: a guessed cause such as `ไม่ทำงาน`, because staff may have recorded the work or a name may be spelled in two ways.

**5 บทบาท NCDs ([ADR-0017](docs/adr/0017-volunteer-care-counts-on-the-ncds-tab.md))**

- **ขั้นของงาน (`Stage`)**
  How far one อสม. has got through the six NCDs items. Every อสม. is in exactly one stage (`getNcdsStage()` in `src/shared/ncds-stage.ts`). Someone who has done a later item but neither screening goes to stage 2, because self-screening is the first item they have not done; the data has no such อสม. so far.

  | Stage | Thai name |
  | --- | --- |
  | `notStarted` | ยังไม่เริ่มงาน |
  | `selfPending` | ยังไม่คัดกรองตนเอง |
  | `citizensPending` | ยังไม่คัดกรองประชาชน |
  | `advicePending` | ยังไม่ให้คำแนะนำ |
  | `partial` | ยังทำไม่ครบ 6 รายการ |
  | `complete` | ทำครบ 6 รายการ |

  For a year that has ended ยังไม่ becomes ไม่ได้, and ยังทำไม่ครบ becomes ทำไม่ครบ.

- **ฐานข้อมูล อสม. (`Doctor-1 data`)**
  The part of `personal_records` that says which อสม. (หมอคนที่ 1) looks after which citizens. Report tabs take counts from it, never people, except for the three fields of กลุ่มศักยภาพ, sex and village on the คัดกรองผู้สูงอายุ tab ([ADR-0020](docs/adr/0020-elderly-tab-definitions-and-person-level-registry-use.md)), where the village of a person on the lists counts only when their row in the file has no `หมู่ที่` ([ADR-0027](docs/adr/0027-keep-every-column-the-source-sends.md)). The ภาพรวม of one service unit takes the main village of each อสม. and no count ([ADR-0026](docs/adr/0026-overview-of-one-service-unit.md)).
  - _Avoid_: `ทะเบียนประชากร` (that is the `/personal` page), and `ทะเบียน อสม.` (that is the list from thaiphc).

- **ทะเบียน อสม. (`Volunteer roster` — [ADR-0029](docs/adr/0029-matching-of-people-and-volunteers-and-the-data-check-page.md), [ADR-0030](docs/adr/0030-the-worker-reads-thaiphc.md))**
  The list of อสม. that thaiphc keeps: who is an อสม. of which service unit and which village. It tells one อสม. from another and gives their village. The totals of the three jobs still come from the reports of the 3-doctor system. It is not the **ฐานข้อมูล อสม.**, which says whom an อสม. looks after. Decided on 2026-12-27 and not built yet.
  - _Avoid_: `ฐานข้อมูล อสม.` for this list, or counting the work of a job from it.

- **ผู้ที่อยู่ในความดูแล (`People in care`)**
  Citizens whose หมอคนที่ 1 is this อสม. and who live in a village of the same service unit.
  - _Avoid_: `ประชากร`, `เป้าหมาย` — the registry does not cover everyone and sets no target.

- **ยังระบุหมู่บ้านไม่ได้ (`Unmatched volunteer`)**
  An อสม. who is not found in ฐานข้อมูล อสม., or who shares a name with another อสม. of the same unit. Always counted and listed.

**นับคาร์บ ([ADR-0018](docs/adr/0018-carb-tab-figures.md))**

- **ขั้นของงานนับคาร์บ (`CarbStage`)**
  How far one อสม. has got through the two items (`getCarbStage()` in `src/shared/carb-stage.ts`). The page splits the first stage in two when the fiscal year before is known; otherwise it reads ยังไม่เริ่มนับคาร์บ. For a year that has ended ยังไม่ becomes ไม่ได้.

  | Stage | Thai name |
  | --- | --- |
  | `notStarted`, listed last year | อสม. เดิมที่ยังไม่เริ่ม |
  | `notStarted`, new this year | อสม. ใหม่ที่ยังไม่เริ่ม |
  | `selfOnly` | นับเฉพาะของตนเอง |
  | `citizensOnly` | นับให้ประชาชนเท่านั้น |
  | `complete` | นับครบทั้ง 2 รายการ |

- **ประชากรในพื้นที่รับผิดชอบ (`Area population`)**
  Everyone in the 3-doctor registry who lives in the villages of a service unit. It is a base to compare with.
  - _Avoid_: `เป้าหมาย`, `กลุ่มเป้าหมาย` — the data sets no target.

**คัดกรองผู้สูงอายุ ([ADR-0020](docs/adr/0020-elderly-tab-definitions-and-person-level-registry-use.md))**

- **คนเดียวกัน (`Same person` — [ADR-0029](docs/adr/0029-matching-of-people-and-volunteers-and-the-data-check-page.md))**
  Two rows of the elderly lists, of the year before or of the ทะเบียนประชากร that are about one person (`src/shared/person-matching.ts`, the only copy of the rules). The name without spaces and the tambon are equal, and the first 8 digits of the national ID do not differ. Of the rows left, an equal birth date beats an equal birth year, and an equal year beats one a year apart; more than a year apart are two people. A row without the digits or the date is matched by the rest. Nobody is matched to the registry when two entries still fit.
  - _Avoid_: matching by the digits alone, or a second copy of these rules in SQL.

- **การคัดกรอง 9 ด้าน (`Dimension`)**
  The nine results of one screening (`ELDERLY_DIMENSIONS` in `src/shared/elderly-screening.ts`), in the order of the source columns: 1 ความคิดความจำ, 2 การเคลื่อนไหวของร่างกาย, 3 การขาดสารอาหาร, 4 การมองเห็น, 5 การได้ยิน, 6 ภาวะซึมเศร้า, 7 การกลั้นปัสสาวะ, 8 การปฏิบัติกิจวัตรประจำวัน, 9 สุขภาพช่องปาก. Each is `ปกติ` or `เสี่ยง`; any other value is no result. The source has numbers only, so the order still has to be checked against the official guide.

- **กลุ่มตามผลการคัดกรอง (`Result group`)**
  Everyone on the lists is in exactly one, except screened people whose results are not known: รอคัดกรอง; คัดกรองแล้ว ผลปกติทุกด้าน; พบความเสี่ยง 1 ถึง 2 ด้าน; พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไป.

- **ความคืบหน้าของ อสม. (`ScreenerState`)**
  Read from the people an อสม. has screened and is still responsible for: คัดกรองครบแล้ว (nobody left waiting), คัดกรองแล้วบางส่วน (both), ยังไม่เริ่ม (nobody screened; ไม่ได้เริ่ม for a year that has ended).
  - _Avoid_: judging words such as `ล่าช้า` or `ไม่ทำงาน`.

- **ผู้ที่ควรได้รับการคัดกรองก่อน (`Priority groups`)**
  People still waiting who were พบความเสี่ยงในปีก่อน, are อายุ 80 ปีขึ้นไป, or are ติดบ้านหรือติดเตียง. One person can be in several groups.

- **กลุ่มศักยภาพ (`Dependency group`)**
  How far an elderly person can move about, as the 3-doctor registry records it: ติดสังคม, ติดบ้าน, ติดเตียง. Without a record the page says ไม่มีข้อมูลกลุ่ม.

- **ใบงาน (`Work sheet`)**
  The Excel list of people still waiting in one village or with one อสม., which staff take out and hand to the อสม.

- **อสม. ที่บันทึกผลเหมือนกันทุกคน (`Uniform results`)**
  An อสม. who screened five people or more with a known result and recorded all of them as ปกติ, or all as เสี่ยง. The page shows them to choose records to review with the service unit.
  - _Avoid_: `ผิดพลาด`, `ผิดปกติ`, `บันทึกเท็จ` — the same result for everyone can be true.

**ทะเบียนประชากร (`/personal`, [ADR-0021](docs/adr/0021-registry-analytics-definitions.md))**

- **ในทะเบียน (`In the registry`)**
  Goes with every count on `/personal`. The registry holds the people registered in the 3-doctor system, not the population of the district.
  - _Avoid_: `ประชากรทั้งอำเภอ`, or a comparison of head counts between service units as populations.

- **กลุ่มเปราะบาง (`Vulnerable groups`)**
  The people `/personal` puts first: those who are ติดบ้านหรือติดเตียง, and those aged 80 and over who are อยู่คนเดียวตามทะเบียน. A figure always says which of the two it counts.

- **อยู่คนเดียวตามทะเบียน (`Living alone in the registry`)**
  The only active person in the registry with that tambon, หมู่ and house number. Relatives who are not registered may live there, so it is a list to check.
  - _Avoid_: `อยู่คนเดียว` where neither the heading nor the button says `ตามทะเบียน`, `ผู้สูงอายุที่ถูกทอดทิ้ง`.

- **ยังไม่ได้จัดกลุ่ม (`Without a dependency group`)**
  Aged 60 and over in the registry, and recorded as neither ติดสังคม, ติดบ้าน nor ติดเตียง. The page says จัดกลุ่มแล้ว for the others.

- **หมอครบ 3 คน (`Three doctors complete`)**
  หมอคนที่ 1 (อสม.), คนที่ 2 and คนที่ 3 all have a name in the registry. Otherwise the page says ยังมีหมอไม่ครบ 3 คน.

- **อสค.** *(อาสาสมัครประจำครอบครัว — Family Health Volunteer)*
  A family member who looks after the health of their own household. The registry records who is a member (`เป็นสมาชิก`). Some service units have almost none on record, which may be missing data.
  - _Avoid_: `ไม่มีผู้ดูแล` for a home without an อสค. member.

- **มีบันทึกโรค (`Recorded disease`)**
  At least one disease group is ticked in the registry. It tells how complete the record is.
  - _Avoid_: `ป่วยเป็น`, `ความชุก`, `อัตราป่วย` — most people have nothing recorded.

- **ยังระบุหน่วยบริการไม่ได้ (`Unit not resolved`)**
  A person whose village has no service unit in the master data and whose unit code matches no unit. Always counted, in the last group.

**Copy rules for Thai text on the page**

- Give every count its classifier: noun + number + classifier (`หน่วยบริการ 17 แห่ง`, `อสม. ที่ยังไม่เริ่ม 649 คน`).
- Join a modifying clause with `ที่` (`อสม. ที่ยังไม่เริ่ม`), and introduce a list with `ได้แก่ … และ…`.
- Write `ร้อยละ 23` in a sentence; `23%` belongs in charts, tables and meters.
- Write the way a Thai health officer speaks. Do not translate English phrases word for word, and do not join phrases with middle dots.
- Keep compounds such as `คัดกรอง`, `นับคาร์บ`, `ผู้ป่วย` and `ปีงบประมาณ`, a number and `คน`, and `ร้อยละ` and its number on one line (`keepWords()`).

### Access Control, Privacy & Operations

- **RBAC Roles** *(Four-Tier Role-Based Access Control — [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md))*
  Frozen role enum `ROLES` and numeric hierarchy `ROLE_RANK` in `src/shared/auth.ts`, enforced by `hasRole()` and `requireAuth()` in `src/worker/middleware/auth.ts`:
  - `SUPER_ADMIN` (rank `4`, shown as `ผู้ดูแลระบบ`) — สสอ.สอง system administrators & operators; unrestricted district-wide view (`scope = []`), unmasked names, access to **ทะเบียนประชากร (`/personal`)**, and exclusive access to **Admin Portal (`/admin`)** and **Sync Console (`/sync`, `/api/sync/*`)**.
  - `ADMIN` (rank `3`, shown as `เจ้าหน้าที่ สสอ.สอง`) — สสอ.สอง district staff users; unrestricted district-wide view (`scope = []`), unmasked names, and read-only access to **ทะเบียนประชากร (`/personal`)**, without `/admin` or `/sync` access (`403`).
  - `UNIT_ADMIN` (rank `2`, shown as `หัวหน้าหน่วยบริการ`) — รพ.สต. unit heads; Service-Unit scoped Dashboard view with unmasked names inside that scope ([ADR-0019](docs/adr/0019-unit-users-read-names-of-their-own-unit.md)). Denied `/personal`, `/admin`, and `/sync` (`403`).
  - `STAFF` (rank `1`, shown as `เจ้าหน้าที่หน่วยบริการ`) — service-unit (รพ.สต.) staff only, because อสม. hold no account; same runtime scope and names as `UNIT_ADMIN`, reserved as a distinct role tier for auditing and future permission refinement. Denied `/personal`, `/admin`, and `/sync` (`403`).
  - _Avoid_: `USER`, `VIEWER`, `MANAGER`, `OWNER` (use exact enum names `SUPER_ADMIN`, `ADMIN`, `UNIT_ADMIN`, `STAFF`).

- **ทะเบียนประชากร (`Personal Registry` / `PERSONAL` — [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md), [ADR-0013](docs/adr/0013-personal-analytics-and-elderly-unit-resolution.md))**
  Master non-fiscal-year citizen registry (`personal_records` + `personal_sync_meta`) synced via a **2-Stage Incremental Resumable Sync** from `3doctor.hss.moph.go.th` (`PersonalController/fetch_personal` + `PersonalController/modalPersonal`). Keyed by upstream `personal_id`, enriched with 9-digit `hospcode` (`สังกัดหน่วยบริการ`; the service unit comes from the village first and from `units.hospcode9` second, [ADR-0021](docs/adr/0021-registry-analytics-definitions.md)), 3-doctor assignments (`หมอคนที่ 1 อสม.`, `หมอคนที่ 2 รพ.สต.`, `หมอคนที่ 3 รพ.`), elderly dependency group, อสค. status, and 7 chronic disease groups. Accessible strictly read-only at `/personal` (`/api/personal/*`) for **`SUPER_ADMIN`** and **`ADMIN`** only (excluded from `/` Dashboard and non-district roles; what the report tabs may take from it is under **ฐานข้อมูล อสม.**), with four tabs of figures (`กลุ่มเปราะบาง`, `ประชากรในทะเบียน`, `3 หมอและ อสม.`, `ความครบถ้วน`) and the list (`ทะเบียนรายชื่อ`, 50/page + filters + Excel summary of totals + audited Detail Modal).
  - _Avoid_: `patient registry`, `population dashboard`, storing plaintext `เลขบัตรประชาชน` in D1, or exposing personal registry rows to `UNIT_ADMIN`/`STAFF`.

- **Service-Unit Scoping** *(Row-Level Access Scoping — [ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md))*
  Server-side data isolation enforced on every dashboard endpoint (`/api/dashboard/*`, `/api/ncds`, `/api/carb/summary`, `/api/elderly/*`, `/api/tambons`). `resolveUserAccessScope()` returns unrestricted district-wide access for `SUPER_ADMIN`/`ADMIN`, resolves active `users.unit_code` assignments + their covered `villages` tambons for `UNIT_ADMIN`/`STAFF` (filtering both `tambon IN (...)` and `unit_code IN (...)` while excluding `unit_code = ''`; screened elderly rows by `unit_code` alone, [ADR-0023](docs/adr/0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)), and fails closed (`['__NO_UNIT__']` / `['__NO_TAMBON__']`, 0 rows) when no active unit is assigned. Prevents cross-unit exposure inside subdistricts shared by 2–3 รพ.สต.
  - _Avoid_: client-only filtering or widening `UNIT_ADMIN`/`STAFF` scope beyond assigned active service units.

- **PDPA Name Masking** *(Server-Side Personal Data Masking — `src/shared/pdpa.ts`)*
  In-transit and display privacy control complying with Thailand's Personal Data Protection Act (PDPA):
  - **`maskName(name)`**: length-based adaptive masking applied per whitespace-separated word (`len === 1` unchanged; `len 2–3` keeps 1 char + `*`; `len 4–6` keeps 2 chars + `**`; `len 7+` keeps 3 chars + `(len - 3)` stars).
  - Every current role reads the names inside its own scope on the report pages ([ADR-0019](docs/adr/0019-unit-users-read-names-of-their-own-unit.md)), so **Service-Unit Scoping** is what protects names there. Applied **server-side** only when `masksReportNames(user)` says so (an unknown role), across the exact whitelisted columns `ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, and `อสม.รับผิดชอบ` (while keeping `คำนำหน้า` unmasked for readability).
  - **`maskPII(text)`**: defense-in-depth log redaction utility scrubbing 13-digit Thai national IDs (plain or dashed, in full or as the source masks them), Thai mobile numbers (`06`/`08`/`09`, `+66`), and sensitive JSON keys (`tel`, `phone`, `mobile`, `ชื่อ-นามสกุล`, `fullName`, `name`, `เลขบัตรประชาชน`, `idCard`, `pid`).
  - _Avoid_: client-side-only masking, wildcard substring header matching (`indexOf('ชื่อ')`), logging raw citizen PII/PIDs.

- **เลขบัตรที่ต้นทางปิดไว้ (`Source-masked ID` — [ADR-0027](docs/adr/0027-keep-every-column-the-source-sends.md))**
  The national ID as the two elderly lists send it: the first 8 digits, and X for the last 5. It tells people of one name apart (**คนเดียวกัน**) and is never the only way to match. No page, file or log shows it. If the source ever sends a full 13-digit number, the parser cuts it to this form (`cutNationalIds()`), the sync goes on, and the `ซิงก์ข้อมูล` page and the audit log say how many cells were cut.
  - _Avoid_: `เลขบัตรประชาชน` alone for this form, or using it as a key.

- **ตรวจสอบข้อมูล (`Data check page` — [ADR-0029](docs/adr/0029-matching-of-people-and-volunteers-and-the-data-check-page.md))**
  The page that lists where the 3-doctor system and thaiphc do not agree: on area data (service units, villages, the unit of a village) and on who an อสม. is (name, service unit, village). An item shows the value of each system side by side and asks staff to make them agree at the source. The page never says which system is right, and nothing can be changed on it. An item leaves by itself once the two sources agree. The results of the three jobs are not compared, because only the 3-doctor system has them. Decided on 2026-12-27 and not built yet.
  - _Avoid_: `ข้อมูลผิด`, `แก้ไขข้อมูล`, `ตั้งค่า`, or any word that names one system as the correct one.

- **ลิงก์มุมมอง (`View Link` — [ADR-0014](docs/adr/0014-url-state-and-return-to-link.md))**
  A link that reopens the same Dashboard view: module tab, fiscal year, comparison year, and ตำบล / service-unit filters. It describes what to show and never grants access, so each recipient sees only the data within their own Service-Unit Scoping. Without a chosen fiscal year it follows the default year on the day it is opened.
  - _Avoid_: `share permission`, `public link`, or treating a link as proof of access.

- **เซสชันทดสอบ (`Test Session` — [ADR-0015](docs/adr/0015-operator-issued-test-sessions.md))**
  A real session that an operator's script creates for a fixed test account, on local or Staging only, so that signed-in pages can be checked without Google login. The Worker applies the same role, scope and name rules as for any user, so a check on Staging never captures a page that lists names.
  - _Avoid_: `login bypass`, `dev login`, or using one on Production.

- **Sync Console (`/sync`, on the page `ซิงก์ข้อมูล`)**
  `SUPER_ADMIN`-only administrative view (`src/client/pages/sync-console-page.tsx`, dark surface) backed by `/api/sync/*` (`src/worker/routes/sync.ts`) and `src/client/lib/sync-client.ts`. Reuses cached AES-256-GCM encrypted CodeIgniter 4 cookies in `moph_upstream_session` (`20-min` TTL, `#24`) for `POST /api/sync/fetch-raw` at `colo: "BKK"`, parses `.xlsx` externally via `@shared/excel-parser` (cutting any full national ID to its first 8 digits), checks `POST /api/sync/touch`, or runs `stage` → `chunk` → atomic `commit` (`abort` on failure) and captures daily progress snapshots (`unit_progress_snapshots`). Supports module keys `NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`, `ELDERLY`, `ALL`, and `PERSONAL` (`PERSONAL_LIST` / `PERSONAL_DETAIL`).
  - _Avoid_: `sync.html` (legacy retired HTML file), `admin panel` (refer to `/admin` as Admin Portal and `/sync` as Sync Console), parsing `.xlsx` inside Worker requests, or assuming legacy CI3 `ci_session`-only login without CSRF refresh.

- **Verification Gate (`pnpm verify`)**
  The unified offline quality gate (`pnpm verify`: `verify:governance` + `typecheck` + `lint` + `format:check` + `test:client` + `test:worker` + `build`) plus secret scan (`gitleaks dir . --redact=100` / `gitleaks git . --redact=100`) that must pass before committing or deploying (`AGENTS.md`). Runs 100% offline with zero external network calls and zero Cloudflare credentials.
  - _Avoid_: using live remote Cloudflare credentials or live upstream calls as an offline gate.

---

### Cloudflare Workers + D1 Architecture Concepts ([ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md) – [ADR-0013](docs/adr/0013-personal-analytics-and-elderly-unit-resolution.md))

- **Worker Proxy-Fetch (`POST /api/sync/fetch-raw`)**
  Sync pattern where the Worker executes strictly I/O-bound CodeIgniter 4 login/session reuse + `GET /main/csrf/refresh` + export `POST` + `GET /main/generate_excel` at **`colo: "BKK"`** using Worker Secrets (`LOGIN_PID`, `LOGIN_PASSWORD`) and streams raw `.xlsx` bytes back to the authenticated caller (`SUPER_ADMIN` browser or `TH Sync Runner`) without parsing `.xlsx` inside the Worker.
  - _Avoid_: parsing `.xlsx` inside the Worker request path or storing MOPH credentials outside Worker Secrets.

- **Registry Snapshot (`personal_unit_snapshots` — [ADR-0022](docs/adr/0022-weekly-registry-snapshots.md))**
  Head counts of the ทะเบียนประชากร per service unit, kept under the day on which a complete weekly refresh started. Never holds a person. It is not the daily progress snapshot (`unit_progress_snapshots`), which counts the work of the three jobs per fiscal year.
  - _Avoid_: `registry backup`, or a snapshot of single people.

- **วันแรกที่พบว่าทำแล้ว (`First day an item was seen done`, `volunteer_item_first_done` — [ADR-0028](docs/adr/0028-two-forms-of-every-report-tab.md))**
  The day of the first sync that saw one item of an **อสม.** done, in Thai time. The sync writes it after a commit and when a file is unchanged; nobody enters it, and it never changes. An item that was already done when recording of its job and fiscal year began is marked, because its day is not the day of the work. Two อสม. of one name in a unit share one entry. No page shows it yet.
  - _Avoid_: `วันที่ทำงาน`; the source does not say on which day the work was done.

- **TH Sync Runner (`scripts/th-sync-runner.mjs`)**
  Headless Node.js CLI scheduled daily (`08:00 ICT` via `3doctor-sync.timer`) on a Thailand host to trigger automatic multi-year syncing (including Oct-1 `getCurrentBudgetYear()` rollover) and resumable `PERSONAL` / `PERSONAL_LIST` / `PERSONAL_DETAIL` backfills. Its weekly `PERSONAL` run ends with a **Registry Snapshot**. Authenticates via `SYNC_RUNNER_TOKEN` (`Authorization: Bearer`, timing-safe SHA-256 verification), keeping Cloudflare Anycast routed through **`colo: "BKK"`**.
  - _Avoid_: relying on Cloudflare Workers Cron Triggers (`scheduled()`) for direct `3doctor.hss.moph.go.th` requests (Cron does not guarantee Thailand `colo: "BKK"` and gets blocked by `uproxy-3`).

- **Sync Checkout (`~/.local/share/3doctor-sync/app`)**
  The copy of `main` on the Thailand host that the sync timers run. It is updated deliberately after a Production deploy and is separate from any development checkout.
  - _Avoid_: pointing the timers at a development checkout, or switching branches in the Sync Checkout.

- **Content-Hash Skip (`POST /api/sync/touch`)**
  D1 write-efficiency optimization: before staging chunks, the caller computes a deterministic SHA-256 `content_hash` of everything that is stored (title lines, headers and rows) and of how many full national IDs were cut, but for the date and time of the export in a title line; when unchanged, `/api/sync/touch` updates only `sync_meta` timestamps (`1` row write) and ensures that a daily snapshot exists (`skipIfExistsForDate: true`) and that the **วันแรกที่พบว่าทำแล้ว** of each item is recorded.

- **จับคู่หน่วยบริการใหม่ (`Forced Re-Resolve`)**
  Operator-initiated re-sync of a dataset whose source content has not changed, bypassing the Content-Hash Skip so that every record is matched to a service unit again using the current unit and registry data and the current order of the steps.
  - _Avoid_: confusing it with `--force-refresh`, which fetches ทะเบียนประชากร details from the source again and does not re-match service units.

- **Atomic Staging Swap (`sync_run_id`)**
  Zero-downtime chunked D1 ingest (`POST /api/sync/stage` → `POST /api/sync/chunk` → `POST /api/sync/commit` / `POST /api/sync/abort`). Active reads filter by `sync_meta.active_run_id`; on verified commit (`received_rows === expected_rows`), `active_run_id` swaps atomically, older runs are pruned, and `captureDailyProgressSnapshot()` updates today's Bangkok snapshot idempotently. `stage` refuses a file that lost more than half of the rows in use (`409 ROWS_DROPPED`, [ADR-0024](docs/adr/0024-work-by-period-and-shrunken-source-files.md)), and one that lost a column of `COMPUTED_COLUMNS` (`409 COLUMNS_MISSING`, [ADR-0027](docs/adr/0027-keep-every-column-the-source-sends.md)). Any other column that came or went is named on the `ซิงก์ข้อมูล` page while the run is in use, and in the audit log (`SYNC_COLUMNS_CHANGED`).

- **PDPA Data Minimization & Encrypted National ID Storage**
  - **The four source files (Zero-Storage of a full number, [ADR-0027](docs/adr/0027-keep-every-column-the-source-sends.md)):** `elderly_wait_records` and `elderly_ok_records` keep `เลขบัตรประชาชน` as the source masks it. A full number never enters a dataset table: `src/shared/excel-parser.ts` cuts it, the Worker refuses a chunk that still holds one under any header (`FORBIDDEN_PII_FIELD`), and the `CHECK` `no_full_national_id` on both elderly tables refuses 13 digits in a row. `RESPONSE_COLUMNS` keeps the masked form out of every response and download.
  - **`ทะเบียนประชากร` (`personal_records`, Encrypted-at-Rest):** National IDs (`citizen_cid`, `doctor1_cid`) are encrypted inside the Worker using **AES-256-GCM** (`PERSONAL_PII_KEY`) with `cid_masked` (`X-XXXX-XXXXX-XX-X`) for table display and `cid_hmac` (HMAC-SHA-256 blind index) for exact 13-digit lookup. Only `SUPER_ADMIN` / `ADMIN` can see a full national ID, on `GET /api/personal/:personalId` with `VIEW_PERSONAL_DETAIL` audit logging (`personal_id` only). A national ID in any other field of the registry is ciphertext in `source_fields_json`, and the text column that it was sent in holds it cut to 8 digits and 5 X ([ADR-0027](docs/adr/0027-keep-every-column-the-source-sends.md)). Stage 2 of the registry sync also decrypts the ID of the citizen, in Worker RAM only, to request details from upstream.
  - _Avoid_: persisting plaintext `เลขบัตรประชาชน` in D1, logging raw national IDs, or relying solely on client-side hiding.

---

## D1 Table-to-Entity Mapping (`migrations/0001_init.sql` – `0016_volunteer_item_first_done.sql` — 19 Tables)

All 19 tables live in Cloudflare D1 (`DB` binding), preserving multi-year `budget_year` (`2565..2650`), Service-Unit Scoping (`UNIT_ADMIN`/`STAFF`), four-tier RBAC, Paid D1 composite read indexes (`0007`), and PDPA invariants:

| D1 Table | Category | Primary Key / Partition | Purpose & Key Invariants |
| --- | --- | --- | --- |
| `users` | Fixed AuthZ Directory | `email` (normalized) | Authorized Google accounts (`tambon`, `role`, `active`, `unit_code`, `added_at`, `notes`, `updated_at`). Joined live with `sessions` (`active = 1`) for instant revocation. |
| `units` | Fixed Reference Registry | `code` (`TEXT`) | Active `รพ.สต.` / service unit metadata (`name`, `tambon`, `subdistrict_code`, `hospcode9`, `legacy_5digit_code`, `service_type`, `notes`, `active`). Enforces unique active `hospcode9` for `/personal` joins and drives `ADR-0009` Service-Unit Scoping. |
| `audit_log` | Fixed Security & Ops Log | `id` (autoincrement) | Append-only event log (`timestamp_ict`, `email`, `scope`, `action`, PII-masked `details`). |
| `oauth_states` | Auth Transient Store | `state` | One-shot OAuth 2.0 CSRF `state` + PKCE `code_verifier` (`expires_at`, 5-min TTL). Consumed atomically via `DELETE ... RETURNING`. |
| `sessions` | Auth Session Store | `token_hash` (SHA-256 hex) | Server-side rolling 1-hour sessions (`user_email`, `expires_at`, `created_at`, `last_seen_at`). Raw opaque token lives only in `HttpOnly; Secure; SameSite=Lax` cookie. |
| `sync_meta` | Multi-Year Sync Pointer | `(budget_year, module_key)` | Live `active_run_id`, `content_hash`, `row_count`, `updated_at`, `last_run`, `last_status`. `items_recorded_since` (`0016`) is the day on which `volunteer_item_first_done` began for that job and year. |
| `sync_runs` | Staging & Audit Ledger | `run_id` | Tracks `staged` / `committed` / `aborted` chunked ingest runs (`expected_rows`, `received_rows`, `actor_email`, `source`). `title_lines_json` and `headers_json` hold the two title lines and the column names of the source file (`0012`, ADR-0027), `NULL` where they are unknown (runs staged before it, or by a sync host that is not updated yet; a Google Sheets import has no title lines). `cut_id_count` is the number of cells whose full national ID was cut (`0013`). `column_changes_json` names the columns that differ from the run in use at that time (`0014`), `NULL` when there is nothing to report. |
| `ncds_records` | Multi-Year Data (`NCDS`) | `(sync_run_id, tambon, row_index)` `WITHOUT ROWID` | 1 row per **อสม.** with inline `unit_code` + Paid read index `idx_ncds_run_unit_tambon`; names are returned only inside the reader's Service-Unit Scoping. |
| `carb_records` | Multi-Year Data (`CARB`) | `(sync_run_id, tambon, row_index)` `WITHOUT ROWID` | 1 row per **อสม.** with inline `unit_code` + Paid read index `idx_carb_run_unit_tambon`; the นับคาร์บ tab gets counts only; names are returned only in the list of อสม. on the ภาพรวม of one service unit (ADR-0026), inside the reader's Service-Unit Scoping. |
| `elderly_wait_records` | Multi-Year Data (`ELDERLY_WAIT`) | `(sync_run_id, tambon, row_index)` `WITHOUT ROWID` | 1 row per awaiting elderly person with inline `unit_code` + `idx_elderly_wait_run_unit_tambon`; `เลขบัตรประชาชน` only as the source masks it, a full number blocked by `CHECK` (`0013`); names are returned only inside the reader's Service-Unit Scoping. |
| `elderly_ok_records` | Multi-Year Data (`ELDERLY_OK`) | `(sync_run_id, tambon, row_index)` `WITHOUT ROWID` | Normalized relational columns (`prefix`, `full_name`, `birth_year_be`, `summary_result`, `screener`, `dim1`..`dim9`, inline `unit_code` found by screener, village or tambon per ADR-0023 and ADR-0027) + `idx_elderly_ok_run_unit_tambon`; `record_json` holds the whole source row (`0011`, ADR-0027), with `เลขบัตรประชาชน` only as the source masks it and the same `CHECK` (`0013`), `NULL` in rows stored before it. Endpoints return only `บ้านเลขที่` and `หมู่ที่` of it (`RESPONSE_COLUMNS`, #186). |
| `unit_progress_snapshots` | Daily Trend Snapshots | `(budget_year, snapshot_date, unit_code)` `WITHOUT ROWID` | Aggregate-only daily per-unit coverage & risk metrics, volunteers done per item, volunteers not started and citizens reached (`Asia/Bangkok` `YYYY-MM-DD`, zero PII) + `idx_unit_progress_snapshots_year_unit_date` powering `GET /api/dashboard/trends` (`ADR-0012`, `ADR-0024`). |
| `volunteer_item_first_done` | First Day of Each Item | `(budget_year, module_key, unit_code, tambon, name_key, item)` `WITHOUT ROWID` | The day (`Asia/Bangkok` `YYYY-MM-DD`) on which a sync first saw an item of an **อสม.** done, for the six NCDs and the two นับคาร์บ items (`0016`, ADR-0028). `tambon` is filled only where `unit_code = ''`. `done_at_start = 1`: already done when recording began. Holds the name of the อสม.; rows are only added, kept permanently, and no endpoint returns them. |
| `personal_records` | Master Registry (`PERSONAL`) | `personal_id` (`TEXT PRIMARY KEY`) | Non-fiscal-year citizen master registry (`hospcode`, profile, address, phone, 3 doctors, elderly group, อสค., 7 diseases, `cid_masked`, AES-256-GCM `cid_encrypted`/`doctor1_cid_encrypted`, `cid_hmac`, `is_active`). `source_fields_json` (`0015`, ADR-0027) holds the raw codes and every field that no column holds in full, without `form` until the details are fetched again; no page or response has it. Strictly `SUPER_ADMIN` / `ADMIN` read-only. |
| `personal_sync_meta` | Master Sync Status (`PERSONAL`) | `id = 1` | Tracks latest Stage 1/Stage 2 counts (`records_total`, `active_count`, `detail_synced_count`), timestamps, status, and `last_colo`. |
| `personal_unit_snapshots` | Weekly Registry Snapshots | `(snapshot_date, unit_code)` `WITHOUT ROWID` | Aggregate-only head counts per service unit, written when a weekly registry refresh completes, under the day it started (`Asia/Bangkok` `YYYY-MM-DD`; `unit_code = ''` for people without a unit). Zero PII ([ADR-0022](docs/adr/0022-weekly-registry-snapshots.md)). |
| `moph_upstream_session` | Upstream Session Cache | `id = 1` | Single-row AES-256-GCM encrypted CI4 cookie jar with 20-min TTL using HKDF subkey from `PERSONAL_PII_KEY` so multi-module and Personal Registry syncs share 1 upstream login (`#24`). |
| `subdistricts` | Song District Master (`5406`) | `code` (`540601`–`540608`) | Canonical 8 Song District subdistricts (`name_th`, `name_en`, `postal_code`) from thaiphc (`ADR-0023`), used across `/admin` and cascading dashboard filters (`ADR-0009`). |
| `villages` | Song District Master (`5406`) | `code` (`5406xxxx`, 85 rows) | 85 villages mapped 1:1 to responsible `units.code` (`village_code_8digit`, `subdistrict_code`, `tambon`, `village_no`, `name_th`, `unit_code`, `is_primary_location`, `households`, `notes`, `active`). Comes from thaiphc and is corrected there (`ADR-0023`). Drives `ELDERLY_WAIT` service-unit scoping (`ADR-0009`). |

> **Archived Legacy Baseline (`gas-deployed/v5.7.0`):** Pre-v6.0.0 Google Apps Script (`src/*.gs`), Google Sheets (`NCDS_DATA`, `CARB_DATA`, `ELDERLY_WAIT`, `ELDERLY_OK`, `META`, `USERS`, `UNITS`, `AUDIT_LOG`), and Cloudflare Pages (`frontend/`) artifacts are preserved in git tag `gas-deployed/v5.7.0` and `docs/archive/`.

---

## Retired / Deprecated Terms (`_Avoid_`)

| Deprecated / Incorrect Term | Canonical Replacement | Reason |
| --- | --- | --- |
| Hardcoded `2569` (`report_budget=2569`, `bgYear=2569`) | **ปีงบประมาณ (`budgetYear`)** partitioned by `(budget_year, sync_run_id)` ([ADR-0006](docs/adr/0006-multi-year-fiscal-year-partitioning-and-ci4-sync.md), [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md)) | Multi-year partitioning permanently retains historical years (`2568`, `2569`, `2570+`) with Oct-1 rollover. |
| `ci_session`-only login / static CSRF token | **CodeIgniter 4 session (`3doctor_ci4_session`) + `GET /main/csrf/refresh` + `csrf_test_name` rotation** | Upstream `3doctor.hss.moph.go.th` upgraded to CodeIgniter 4 and rotates `csrf_cookie_name` on every POST. |
| Tambon-only access scoping (`filterByTambon` only) | **Service-Unit Scoping** (`resolveUserAccessScope()` → `tambon IN (...) AND unit_code IN (...)`, [ADR-0009](docs/adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md); screened elderly rows by unit alone, [ADR-0023](docs/adr/0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)) | Prevents cross-unit exposure inside subdistricts shared by 2–3 รพ.สต. |
| GAS (`src/*.gs`, `appsscript.json`, `clasp`, `frontend/`, `npm run verify`) | **Single Worker + Static Assets + D1** (`src/client/`, `src/worker/`, `src/shared/`, `pnpm verify`, [ADR-0007](docs/adr/0007-cloudflare-workers-d1-single-worker-migration.md)) | Legacy v5.7.0 GAS architecture retired after v6.x Workers + D1 production cutover (preserved in tag `gas-deployed/v5.7.0`). |
| GIS One Tap / GIS button login | **OAuth 2.0 + PKCE** (`POST /api/auth/start` → `/auth/callback` → `POST /api/auth/exchange`) | Eliminated sticky cached-credential loops and token handoffs. |
| Root `index.html` / `sync.html` / CSV export | React SPA (`src/client/`) + lazy SheetJS `.xlsx` export | Legacy v4.x HTML archived to `docs/archive/legacy-index.html`; `.xlsx` ensures native Thai UTF-8 support. |
| `.scratch/` local tracker | **GitHub Issues** (`9GotStory/3doctor-dashboard`) | GitHub Issues is the sole SSOT; no local markdown tracker fallback. |
| Persisting plaintext `เลขบัตรประชาชน` in database | **Source-masked form only (elderly lists) / AES-256-GCM + HMAC (`personal_records`)** ([ADR-0027](docs/adr/0027-keep-every-column-the-source-sends.md), [ADR-0008](docs/adr/0008-personal-registry-and-four-tier-rbac.md)) | A full Thai national ID must never be stored in D1 as plaintext. |
