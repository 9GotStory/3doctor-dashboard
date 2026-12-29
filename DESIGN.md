# Design System — 3Doctor Dashboard (`DESIGN.md`)

> **As-Is Baseline Snapshot — Mandatory PO Design Approval Gate**
>
> This document follows the **Open `DESIGN.md` Spec**. §2.5 holds the approved language for redesigned pages; the rest records the **As-Is** design system extracted directly from the live production frontend (`src/client/`, migrated verbatim from `frontend/src/` in `#19`). **No UI redesign, token replacement, or new visual direction is permitted without explicit Product Owner (PO) Design Approval** per [docs/agent-workflow.md](docs/agent-workflow.md).

---

## 1. Visual Theme & Aesthetic Direction

3Doctor Dashboard uses a dual-surface clinical design language tailored for Thai public health staff (สำนักงานสาธารณสุขอำเภอสอง — สสอ.สอง):

- **Light Clinical Theme (`/login`, `/auth/callback`, `*`; `/`, `/personal` and `/admin` follow §2.5):** Cool clinical slate canvas (`oklch(0.98 0.01 240)`) paired with crisp white cards (`oklch(1 0 0)`), subtle 1px slate borders (`oklch(0.90 0.01 240)`), and a restrained teal primary accent (`oklch(0.45 0.10 200)`). High legibility for dense Thai tables, KPI progress bars, and multi-module health charts on both desktop monitors and mobile screens.
- **Dark Operational Surface (Exception — `/sync` Sync Console):** Scoped via the `.dark` wrapper (`@custom-variant dark (&:is(.dark *))`) using `bg-zinc-900`, `border-zinc-800`, and a pure-black `bg-black` monospace `Terminal` log viewer to clearly distinguish privileged `SUPER_ADMIN` ingestion operations from routine analytics views.

---

## 2. Color Palette & Tokens

### 2.1 Core CSS Custom Properties (`src/client/index.css`)

Defined on `:root` and mapped via Tailwind CSS v4 `@theme inline`:

| Token | Value | Role / Usage |
| --- | --- | --- |
| `--background` | `oklch(0.98 0.01 240)` | Page background (cool clinical off-white) |
| `--foreground` | `oklch(0.20 0.02 240)` | Primary text |
| `--card` | `oklch(1 0 0)` | Card, main tab container, sticky table cell background |
| `--card-foreground` | `oklch(0.20 0.02 240)` | Card body text |
| `--popover` | `oklch(1 0 0)` | Popover & dropdown surfaces |
| `--popover-foreground` | `oklch(0.20 0.02 240)` | Popover text |
| `--primary` | `oklch(0.45 0.10 200)` | Clinical teal brand accent, primary buttons, header icon/org label |
| `--primary-foreground` | `oklch(0.98 0.01 240)` | Text/icons on `--primary` |
| `--secondary` | `oklch(0.95 0.02 240)` | Secondary button & subtle surface fills |
| `--secondary-foreground` | `oklch(0.30 0.05 240)` | Text on `--secondary` |
| `--muted` | `oklch(0.95 0.01 240)` | Page wash (`bg-muted/30`), filter bar wash, table hover (`bg-muted/50`) |
| `--muted-foreground` | `oklch(0.55 0.02 240)` | Subtitles, metadata timestamps, pagination counts, helper text |
| `--accent` | `oklch(0.93 0.05 200)` | Soft teal hover/selection tint (`hover:bg-accent`) |
| `--accent-foreground` | `oklch(0.30 0.05 240)` | Text on `--accent` |
| `--destructive` | `oklch(0.58 0.20 25)` | Destructive actions & error states |
| `--destructive-foreground` | `oklch(0.98 0.01 240)` | Text on `--destructive` |
| `--border` | `oklch(0.90 0.01 240)` | Default borders across cards, tables, tabs |
| `--input` | `oklch(0.90 0.01 240)` | Form input & native `<select>` border |
| `--ring` | `oklch(0.45 0.10 200)` | Focus-visible ring (`outline-ring/50`, `focus-visible:ring-ring`) |

### 2.2 Semantic Role & Status Badges

Extracted from `src/client/components/layout/header.tsx` and the former `carb-table.tsx`:

| Surface / Concept | Tailwind Classes | Notes |
| --- | --- | --- |
| `SUPER_ADMIN` badge (`ผู้ดูแลระบบ`) | `bg-violet-100 text-violet-700 hover:bg-violet-100` | Names from `nameRole()`, the same as on `/admin` |
| `ADMIN` badge (`เจ้าหน้าที่ สสอ.สอง`) | `bg-indigo-100 text-indigo-700 hover:bg-indigo-100` | |
| `UNIT_ADMIN` badge (`หัวหน้าหน่วยบริการ`) | `bg-blue-100 text-blue-700 hover:bg-blue-100` | |
| `STAFF` badge (`เจ้าหน้าที่หน่วยบริการ`) | `bg-emerald-100 text-emerald-700 hover:bg-emerald-100` | |
| Status Done chip (`✓` / `✓ N คน`) | `bg-emerald-100 text-emerald-700` | Rounded pill (`rounded-full`); uses `text-emerald-700` for WCAG 2.1 AA contrast |
| Status Pending chip | `bg-amber-50 text-amber-700` | Truncated pill (`max-w-[80px] truncate`, full text in `title`) |
| Rejected View Link filters notice (`/`) | `border-b border-kram-rule bg-kram-wash text-kram-ink text-sm` | `role="status"` strip below the masthead with a dismiss button; one generic wording that never names the rejected value |
| Empty cell placeholder | `text-muted-foreground/30` | Em-dash (`—`) |
| Missing figure (Overview cards, matrix) | `text-muted-foreground` | "ไม่มีข้อมูล", never `0%` or an em-dash; such rows sort last in both directions (#78) |

### 2.3 Dark Sync Console Surface (`src/client/pages/sync-console-page.tsx`, `terminal.tsx`, `features/sync/utils.ts`)

| Element | Classes | Notes |
| --- | --- | --- |
| Page wrapper | `dark min-h-screen bg-background text-foreground` | Activates Tailwind `.dark` variant |
| Main console card | `bg-zinc-900 border-zinc-800` | Title `text-zinc-100`, description `text-zinc-400`; header stacks vertically on mobile (`flex-col sm:flex-row`) |
| Fiscal year `<select>` | `h-10 sm:h-9 w-full sm:w-auto rounded-md border border-zinc-700 bg-zinc-800 px-3 text-base sm:text-sm text-zinc-100` | Paired with `Calendar` icon (`size-4 text-zinc-400`); marks current year with `(ปัจจุบัน)` |
| Auto-Sync target year banner | `bg-zinc-800/50 border border-zinc-800 rounded-lg px-4 py-2.5 text-xs` | `Clock` icon (`size-3.5 text-sky-400`) + `text-amber-400` line when the buttons sync another year |
| Module trigger buttons | `bg-zinc-800 border-zinc-700 hover:bg-zinc-700 text-zinc-100 hover:text-zinc-100` | Module icons: NCDs `text-emerald-400`, CARB `text-orange-400`, Elderly `text-violet-400`, ALL `text-sky-400` |
| Status cards & live banner | `bg-zinc-800/50 border border-zinc-800 rounded-lg` | Dataset names from `SYNC_NAMES`, dates in Thai, a failed result and the count of full national IDs that were cut and the columns that came or went in `text-amber-400`; heading `ข้อมูลล่าสุดของปีงบประมาณ {year}` |
| `Terminal` log frame | `bg-black border border-zinc-800 rounded-lg` | Header bar `text-zinc-500 border-b border-zinc-800`, scroll viewport `max-h-96` |
| Terminal log levels (`classifyLog`) | `success: text-emerald-400`, `error: text-red-400`, `warning: text-amber-400`, `info: text-sky-400`, `muted: text-zinc-500`, `default: text-zinc-200` | By the sign at the start of a line (`✅`, `❌`, `⚠️`, `──` for a dataset); other lines are plain |

### 2.4 Module & Chart Palette

- **NCDs:** uses §2.5.
- **CARB:** uses §2.5.
- **Elderly:** uses §2.5.

### 2.5 Pace Visual Language (approved 2026-12-24, [ADR-0016](docs/adr/0016-pace-concept-and-visual-language.md))

Used by the redesigned Overview tab and by each later page as its own issue replaces the old design. Redesigned surfaces do not use §2.4 or the red/green rows of §2.2.

| Token | Value | Role |
| --- | --- | --- |
| `kram` | `#1E2E5C` | Page masthead and verdict band; white text on it |
| `kram-edge` | `#4A5C99` | Control borders on the masthead |
| `kram-ground` | `#F3F5F9` | Page background |
| `kram-rule` / `kram-control` | `#DCE2EE` / `#BFC8DB` | Hairlines and control borders on white |
| `kram-line` | `#2F4079` | Hairlines, controls and empty bar track on the masthead |
| `kram-pale` | `#C9D3F0` | Secondary text and thinner bars' labels on the masthead |
| `kram-fill` | `#2B3F86` | Work done in meters on white, primary button, pressed chip |
| Pace chart bars | `#F4F6FC` (job), `#A9B8E6` (item) | Work done on the masthead, where `kram-fill` has no contrast |
| `kram-track` | `#E1E6F2` | Empty part of a meter |
| `kram-wash` | `#EEF2FA` | Expanded row background |
| `kram-ink` / `kram-soft` | `#161F3D` / `#525D7A` | Primary and secondary text on white |
| `today` | `#D97706` (on white), `#F5A524` (on `kram`) | The "today" line and tick, and nothing else |

- **Pace chart:** Recharts horizontal bars on a month axis from ต.ค. to ก.ย. with one vertical "today" line. Each bar ends with its percentage and one count. The chart has a text alternative that states the same figures.
- **Jobs started per อสม. (`การเริ่มงานของ อสม.`):** two 38px bars on one 0–100% scale, อสม. above the people waiting with them. None started is `kram-fill`, then `#8798D6`, `#B4C0E6` and `#D5DCF1`; people who cannot be matched to an อสม. are hatched. This is the one place where the darkest part is the least done, because the section is about that part. A count stands inside a part that has room for it, and every part has a tooltip. Unit rows reuse `kram-fill` for the same group and `#D5DCF1` for the rest, on one scale of people. With one unit on view its อสม. follow in a `ListTable` instead: one small block per item, `kram-fill` when done and `kram-track` when not, and an 11px bar of the elderly people as long as there are people, `kram-fill` for those screened and `#C3CBE0` for those waiting. The figures always stand beside them; a report without the name of the อสม. reads `ไม่มีชื่อในรายงาน` instead. Under the figures, in 14px, come the items not done and then `ขั้นต่อไป` in `kram-soft` with the step in semibold (ADR-0028); neither uses a colour of its own.
- **Meter with a "today" tick:** a 10px bar on `kram-track`, filled with `kram-fill`, with a 2px `today` tick that extends past the bar. The percentage stands beside it and one count stands under it.
- **Question chip:** a rounded filter button whose label is a question or finding in plain Thai, followed by the number of units that match. `aria-pressed` marks the selected one.
- **Expandable row:** the whole row is one button with `aria-expanded`; the detail opens in place on `kram-wash` and moves no focus. Its columns line up with the row: talking points and links, then one list of counts per job, with bars without a "today" tick.
- **Missing data:** the words "ไม่มีข้อมูล" in place of the meter, never an empty bar.
- **Text:** `IBM Plex Sans Thai Looped` for every role, weights 400, 500, 600 and 700, 14px minimum, tabular figures. It is loaded from the Google Fonts hosts that the CSP already allows.

**Charts on the 5 บทบาท NCDs tab.** Each question gets the chart that fits it. Every chart is Recharts unless noted, with a tooltip and a text alternative.

| Question | Chart |
| --- | --- |
| Where do the volunteers stand? | Ranked horizontal bars, one per stage |
| Is each item keeping pace? | Bullet bars: share done, the "today" line and a marker for last year's result |
| Does the number of people in care matter? | Columns on one baseline, one per ordered band |
| How much of the work for the people in care is done? | Four meters (HTML) with the figures in words |
| What share of the people in care did each volunteer screen? | Ordered bands as horizontal bars, with head counts |
| How many citizens did each volunteer screen? | Histogram, with last year as a stepped line on the same axis |
| How do the stages split per unit, village or sex? | Stacked horizontal bars in the stage ramp, by percent or head count |
| How does one unit stand on one item? | Heatmap table (HTML), one hue, with the figure in every cell |

**Charts on the นับคาร์บ tab** ([ADR-0018](docs/adr/0018-carb-tab-figures.md), built in #94–#97). It uses the charts above for the same questions, and these:

| Question | Chart |
| --- | --- |
| Do few people start, or do they count few citizens? | One segmented bar per whole (HTML) with the count and share of each part in its legend |
| How much faster must the work go? | Paired bars: the daily rate so far and the daily rate needed to equal last year |
| How many citizens did each volunteer count for? | One histogram per fiscal year on a shared horizontal axis, each with its own vertical scale |
| How far does each unit reach into its population? | Bullet bars per unit: people counted as a share of the population, the "today" line and a marker for last year's result. Bars stop at 100%; the figure beside them does not |

The นับคาร์บ stages use four steps of the ramp below: `#A3B0E0`, `#6C80C9`, `#3A4F9E`, `#1E2E5C`. Red, yellow and green thresholds are not used.

**Stage ramp**, from not started to all six done: `#A3B0E0`, `#8798D6`, `#6C80C9`, `#5268B8`, `#3A4F9E`, `#1E2E5C`. It is one hue that gets darker at every step, and its lightest step has 2.1:1 contrast on white, so the segments keep a 1px white gap, a legend and a tooltip. Darker means further along, not better or worse.

**Charts on the คัดกรองผู้สูงอายุ tab** ([ADR-0020](docs/adr/0020-elderly-tab-definitions-and-person-level-registry-use.md)):

| Question | Chart |
| --- | --- |
| How do all people split into waiting and result groups? | One bar per group on the indigo header (HTML buttons), each on a track that stands for everyone. Waiting `#8798D6`, screened groups `#F4F6FC`. A bar opens its list |
| Is screening keeping pace? | Cumulative line: solid with a point for each day that was measured, dashed for the average rate so far, dotted for an even pace to the end of the year, the "today" line, and hollow markers for the final results of the two years before |
| How far has each unit come? | Bullet bars per unit in `#1E2E5C`: share screened, the "today" line, a marker for last year's result and, from `xl`, the number of people waiting |
| How does a whole split in two or three? | 100% stacked horizontal bar per group, with head counts in the legend and tooltip |
| What became of last year's groups? | 100% stacked horizontal bar per result of last year: at risk `#1E2E5C`, normal `#5268B8`, waiting `#8798D6`, on neither list `#DDE3F0` |
| Which people should come first? | One row per priority group: a thin bar in `#8798D6` on a track that stands for everybody waiting, and a button with the count that opens the list |
| How many people wait for each volunteer? | Histogram with one column per head count and an open last column (15 or more) |
| Which groups are screened less than others? | Small multiples of horizontal bars on one scale, each with an ink line for the share of everybody on view. A group under 10 people shows its count and no bar |
| Which villages hold the backlog? | Ranked horizontal bars, the first fifteen with a button for all. Never a treemap |
| Which dimensions show a risk? | Bullet bars per dimension in `#1E2E5C` with a marker for last year's result, on an axis that ends at the next ten percent. A name opens the detail beside it |
| In how many dimensions is each person at risk? | One segmented bar (HTML): none `#6C80C9`, one `#5268B8`, two `#3A4F9E`, three or more `#1E2E5C` |
| Is a risk found more often with age? | Columns on one baseline, one per age band. A band under 10 people has no column |
| Which unit finds which dimension more often? | Heatmap table (HTML) in the ramp of `UnitHeatmap`, scaled to the next ten percent, with the figure in every cell. A cell is a button that opens the list. Below `lg` it becomes one block per unit. Units with under 50 known results come last, without colour |
| Which dimensions are found together? What became of last year's risk? | HTML bars beside their figures in `#1E2E5C`; one segmented bar (HTML): still at risk `#1E2E5C`, normal now `#5268B8` |
| What share did each volunteer record as at risk? | Histogram in fixed bins, with the two ends (everyone normal, everyone at risk) in the stronger colour (`#1E2E5C`, the others `#6C80C9`) |
| How many volunteers per unit recorded one result for everyone? | Stacked horizontal bars by head count: everyone at risk `#1E2E5C`, everyone normal `#5268B8`, with all volunteers of the unit who screened as a note |

One colour means waiting (`#8798D6`) and one means screened (`#1E2E5C`), everywhere on the tab. A split of the screened people uses steps of the stage ramp between them, and `#DDE3F0` marks people who are on neither list this year. Volunteers use `#1E2E5C` (finished), `#6C80C9` (part-way) and `#C9D3F0` (not started); so do the people waiting where they are split by the state of their volunteer, because that bar stands under the volunteers' own.

**Charts on `/personal`** ([ADR-0021](docs/adr/0021-registry-analytics-definitions.md), for #113–#116). It uses ranked horizontal bars and segmented bars as above, and these:

| Question | Chart |
| --- | --- |
| What do homebound and bedridden people have? | Track bars (HTML) on one 0 to 100 scale in `kram-fill`, with the share and the head count beside each. Under 10 people, head counts and no bars |
| Which units and villages have the most? | Ranked horizontal bars (HTML) in `kram`, `RankedBars`: each row that has a list is one button with the name, the bar, the count and its share. Below `lg` the name and count stand above the bar. Villages start with the first fifteen |
| Whom do older people live with? | One segmented bar (HTML): alone according to the registry `#1E2E5C`, only with older people `#6C80C9`, with younger people `#C9D3F0`. The heading says "ตามทะเบียน", so the segments say only `อยู่คนเดียว`; the notes of the tab say what it means |
| How old are the people in the registry? | Population pyramid: horizontal bars per five-year band, men on the left and women on the right, on one scale that starts at 0 in the middle, `AgePyramidChart`. Ages 60 and over in `#1E2E5C`, the others in `#8798D6`. The axis shows no minus sign |
| Which older people have no dependency group? | Stacked columns per year of age, `GroupGapChart`: with a group in `kram-fill`, without one hollow (`#EEF2FA` with an edge of `#8798D6`), because it is not there yet. Beside it, one segmented bar per age band: ติดสังคม `#C9D3F0`, ติดบ้าน `#6C80C9`, ติดเตียง `#1E2E5C` |
| Who has all three doctors? | One segmented bar (HTML) of the combinations, `DOCTOR_GAP_COLORS`, from `#C9D3F0` (all three) to `#161F3D` (no doctor 1) |
| How many people or households does each อสม. have? | Histogram of a count, `ColumnChart`: equal bins that start at 0, an open last bin, and the median in words. The figure stands on every column, so a phone has no value axis. `#8798D6`, with `#1E2E5C` from the number that the text and the filter of the list name. No line marks a "right" number, because there is no standard. A switch replaces it with the list of อสม. by name |
| How old are the อสม., and where are the older ones? | Columns per age band, `ColumnChart`, with 60 and over in `#1E2E5C`. Beside them, bars (HTML) of the share per unit on a track from 0 to 100, with the share and `n จาก m คน`. Under 10 known ages, the count and no bar |
| How many people does each doctor 2 have? | `RankedBars` without buttons, because the list has no filter for doctor 2: the count, the units and the number of villages. The first fifteen, with a button for all |
| How does a whole split per unit? | 100% stacked horizontal bars, sorted by the segment that stands on the baseline, because only that segment can be compared across rows. The age mix of a unit (HTML) uses `#1E2E5C` (60 and over, on the baseline, with its share as the label), `#8798D6` (15 to 59) and `#C9D3F0` (under 15). Under 10 people, the head count and no bar |
| How complete is each field? | Completeness bars (HTML), `ShareRow`: one bar per field on one 0 to 100 scale, from the most complete down, with the share and the head count beside it |
| Which unit misses which field, or which doctor? | Heatmap table (HTML) in one hue on a scale from 0 to 100, where darker means that more is missing, with the figure in every cell and the meaning of the ramp above the table. A cell that has a list is a button (`HeatCell`, shared with the elderly dimensions). Under 10 people, the count without colour. With three columns it stays a table on a phone. With seven it becomes one block per unit below `lg`, the first five with a button for all. Where only some columns have a list, the figure of a button is underlined, and the notes say so |

Missing data is not a bad result: these charts use the indigo ramp and no red, yellow or green.

The rules of ADR-0021 on wording hold for every part of the page, above all "ในทะเบียน" and "ตามทะเบียน": the heading, the title or the button says it once, and labels under it may leave it out.

### 2.6 Page Copy (#162, #170)

The Product Owner found the first version of these pages cluttered with text. A chart, its title and its key carry the message; words fill the gaps.

- **Headline:** one short finding per page, on one line at 1440px. The line above it gives the day of the fiscal year, the line under it the date of the data.
- **Section heading:** a noun phrase (`ความคืบหน้าของงาน`), never a question or a sentence. A panel title says what the panel counts, such as `อสม. 1,096 คน`.
- **No text that repeats a chart.** A line under a heading is allowed only for something the chart cannot show, and it is one short sentence.
- **Buttons and tabs** name what opens, in a few words. No line tells the reader to press something that already looks like a button.
- **Notes about method, sources and limits** go to one closed block at the end of the page, `วิธีอ่านข้อมูล` (`report/data-notes.tsx`). Each note is one short sentence where it can be. What the chart already shows, such as its order or its full width, is not a note. A caution is never deleted, only moved or merged into another note.
- **Empty cells** of a list show a grey `–`, with the words for screen readers.
- **Empty panels** are not drawn when the section still has another panel; the notes say why. A section with nothing to show says so in one sentence. A failed load always shows its message and `ลองใหม่`.
- **Screen readers** keep the full meaning: captions, table headers and `aria-label` may be longer than what is on the page.
- Wording: see ถ้อยคำบนหน้าเว็บ in [GLOSSARY.md](GLOSSARY.md). Sentences follow Thai grammar: the classifier follows the number, `ที่` links a clause to its noun, lists end with `และ`.

---

## 3. Typography & Numeric Formatting

Loaded via Google Fonts in `index.html` (`<html lang="th">`) and mapped in `src/client/index.css`:

| Role | Font Stack | Loaded Weights | Usage |
| --- | --- | --- | --- |
| `--font-sans` | `'Sarabun', 'Inter', system-ui, -apple-system, sans-serif` | `400, 500, 600, 700, 800` | All Thai & English UI copy, headings, labels, tables |
| `--font-mono` | `'IBM Plex Mono', 'JetBrains Mono', monospace` | `500, 600` | Organization eyebrow (`สำนักงานสาธารณสุขอำเภอสอง`), `Terminal` log output |

- **Type Scale Patterns:**
  - Page `<h1>` (`Header`): `text-xl sm:text-3xl font-extrabold leading-snug`
  - Module `<h2>`: `text-xl font-bold`
  - Chart / Card title: `text-base` (`CardTitle`)
  - Body / Table text: `text-sm` (`text-base md:text-sm` / `text-base sm:text-sm` on mobile inputs/selects to prevent iOS Safari auto-zoom)
  - Metadata / helper text: `text-xs text-muted-foreground`
  - Tabular numbers: `tabular-nums` applied on heatmap percentage cells for clean vertical column alignment; Thai locale grouping (`toLocaleString('th-TH')`) for volunteer counts.

---

## 4. Layout, Spacing & Elevation

- **Page Shell (`sync-console-page.tsx`):** `dark min-h-screen bg-background`, centered container `max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6`.
- **Auth Shell (`login-page.tsx`, `auth-callback-page.tsx`):** Centered `min-h-screen flex items-center justify-center bg-muted/30 p-4` with `Card className="max-w-md w-full"`.
- **Dashboard Shell (`dashboard-page.tsx`, §2.5):** `bg-kram-ground` page with a full-width `bg-kram` masthead and content at `max-w-[1240px]`:
  1. Masthead: `Header` (brand, role, links), then the four module tabs (`ภาพรวม` is the default for everyone) beside `GlobalFilterBar` (fiscal year, tambon and unit multi-selects, or a scoped-unit badge for single-unit users, and `ล้างตัวกรอง`)
  2. Overview: continues the masthead with the pace header, then `การเริ่มงานของ อสม.`, the unit roster (with one unit on view, the list of its อสม. inside the same section and `ผู้รอคัดกรองรายหมู่บ้าน`) and `ผลงานตามช่วงเวลา` on the light ground
  3. The other tabs: a report header that continues the masthead, then white panels on the light ground
- **Additional Light Workspaces (`/personal` & `/admin`):**
  - **`/personal` (`SUPER_ADMIN` / `ADMIN`, Read-Only, §2.5):** `bg-kram-ground` page with the `bg-kram` masthead of the dashboard shell: `Header`, one computed sentence, the sync times and the search for a person. Under it, underlined tabs with a short name on a phone: `กลุ่มเปราะบาง` (default), `ประชากรในทะเบียน`, `3 หมอและ อสม.`, `ความครบถ้วน` and `ทะเบียนรายชื่อ` (50 per page: filters of daily use in view and the others behind `ตัวกรองเพิ่มเติม`, which says how many are in use; then one sentence, `ListTable` and `Pager`). A list opened from a figure moves the focus to its tab.
  - **`/admin` (`SUPER_ADMIN` only, §2.5):** The shell of `/personal`: `Header`, one sentence on the accounts and a line on areas and log, then underlined tabs (`page-tabs.ts`): `ผู้ใช้งาน`, `หน่วยบริการ` (read-only, with the villages) and `บันทึกการใช้งาน`. Each is a filter panel, a count and a `ListTable`. The account form is a dialog of `max-w-2xl` with radio buttons that explain each role, checkboxes for units, a body that scrolls, and the problem and the buttons always in view below it. It keeps the focus inside, closes with Escape and gives the focus back.
- **Border Radius Scale (`--radius: 0.75rem`):**
  - `--radius-sm`: `calc(var(--radius) - 4px)` (`8px`)
  - `--radius-md`: `calc(var(--radius) - 2px)` (`10px`)
  - `--radius-lg`: `var(--radius)` (`12px`, `rounded-lg` heatmap/terminal frames)
  - `--radius-xl`: `calc(var(--radius) + 4px)` (`16px`, `rounded-xl` `Card` / `Skeleton` / mobile cards; main dashboard frame uses Tailwind's default `rounded-2xl` / `1rem`)
- **Elevation:** `Card` uses `border` + `shadow-sm`; lists and panels use flat 1px `border` separation; `shadow-xs` on interactive buttons/inputs/selects; `shadow-lg` reserved for floating popovers (`TambonMultiSelect` dropdown) and chart tooltips.

---

## 5. Component System & UI Patterns

Configured in `components.json`: **shadcn/ui `new-york`** (`rsc: false`, `baseColor: slate`, `cssVariables: true`) + **Radix UI** primitives + **`lucide-react`** icons + **Sonner** (`<Toaster position="top-right" richColors />`).

### 5.1 Core Primitives (`src/client/components/ui/`)
- `Button` (`default`, `destructive`, `outline`, `secondary`, `ghost`, `link`; sizes `default` `h-9`, `sm` `h-8`, `lg` `h-10`, `icon` `size-9`).
- `Card`, `Badge`, `Progress`, `Tabs`, `Skeleton` (`card-skeleton.tsx`).
- Custom project components: `Terminal`, `TambonMultiSelect`, `UnitMultiSelect`, `Header`, `ChunkErrorBoundary`.

### 5.2 Data Visualization & Executive Heatmaps
- **Recharts 3 Charts:** Wrapped in `<ResponsiveContainer width="100%" height={...}>` with mobile/desktop height adaptation via `useIsMobile()`:
  - `PaceChart` (§2.5; lazy, custom bar shape, `accessibilityLayer` off because the wrapper has `role="img"`)
  - `WorkByPeriodCard` (lazy collapsible card on Overview: columns of work added per day or week in `7 วัน` / `30 วัน` / `90 วัน` / `ทั้งปี`, shaded where no daily figures exist, and a list of units; from `unit_progress_snapshots`)
  - `StageChart` (stages on the indigo header of the NCDs and นับคาร์บ tabs) and `ItemPaceChart` (their items against today and the end of last fiscal year), both in `src/client/features/report/`, `StageBarsChart` (stages per service unit, village or sex; in the unit view the names beside it are buttons; shared by the NCDs, นับคาร์บ and คัดกรองผู้สูงอายุ tabs), `UnitTrackChart` (a share per service unit with the "today" line and last year's result: people counted against the population on นับคาร์บ, people screened and risks per dimension on คัดกรองผู้สูงอายุ), `CoverageLineChart` (คัดกรองผู้สูงอายุ, share screened by day), `BacklogChart` (the same tab, volunteers by people waiting), `GroupCoverageChart` (the same tab, share screened per group of people), `AgeRiskChart` (the same tab, share at risk per age band), `RecordShareChart` (the same tab, volunteers by the share they recorded as at risk) and `CitizensChart` (histogram of volunteers by citizens screened, last fiscal year as a stepped line), `LoadChart` (share started per band of people in care) and `CoverageChart` (volunteers by share of the people in care whom they screened)
  - `AgePyramidChart` and `GroupGapChart` (ประชากรในทะเบียน on `/personal`, lazy), and `ColumnChart` (3 หมอและ อสม. on the same page, lazy)
- **`UnitHeatmap` (NCDs, §2.5):** HTML table of unit × item with the share in every cell. One indigo hue from `#EEF1FA` to `#8798D6` below 50% with `kram-ink` text, and from `#5268B8` to `kram` from 50% with white text, so the figure keeps 4.5:1 contrast (`getHeatStyle`, shared with the elderly dimensions). The unit name in each row is the button, `min-h-10`; cells take no focus because the table headers already name each figure. Item names stand upright on phones.

---

## 6. Responsive & Mobile Strategy

Primary mobile breakpoint: **`useIsMobile()` → `(max-width: 767px)`** (`src/client/hooks/use-media-query.ts`, lazy `matchMedia` initialization to avoid first-render layout flash).

- **Filter Bar Mobile Grid:** `grid grid-cols-2 sm:flex gap-2 sm:gap-3` with full-width search input (`col-span-2 sm:flex-1`) and full-width controls below.
- **Touch Targets & iOS Zoom Prevention:**
  - Native `<select>` controls — including Dashboard `เลือกปีงบประมาณ`, Sync Console `เลือกปีงบประมาณที่จะซิงก์`, and table status/result filters — use **`h-10 sm:h-9`** (`40px` mobile touch target) and **`text-base sm:text-sm`** (`16px` mobile font size preventing iOS Safari focus zoom).
  - Primary `Button size="lg"` is `h-10` (`40px`); interactive filter pills and toggles maintain `min-h-10` (`40px`); heatmap cells are `min-h-12` (`48px`).
- **Compact Mobile Header & Tabs:** Long button labels (`กลับหน้าแรก`, `ข้อมูลประชากร`, `จัดการระบบ`, `ซิงก์ข้อมูล`, `ออกจากระบบ`, `Excel`) collapse to icon-only on `<640px` (`hidden sm:inline`). The three sections of คัดกรองผู้สูงอายุ (`ความคืบหน้า`, `ผลการคัดกรอง`, `รายชื่อและใบงาน`) are underlined tabs that fit `390px` and scroll sideways below that.
- **Lists of people and work sheets (`features/report/list-parts.tsx`):** A white filter panel with labelled fields (`min-h-10`), then the filters in use as removable chips and the count (on `/personal` one sentence that names both, with a clear button), and the list. A table from `1024px`, one card per row below that; never a table that scrolls sideways. The nine dimension results are numbered squares, dark for at risk and dashed for unknown, with the same result in words above them. A button that cannot be used for a moment gets `aria-disabled`, so that it keeps the keyboard focus.

---

## 7. Accessibility & Motion Guidelines

- **WCAG 2.5.3 Label in Name:** Role badges in `Header` show the full role name, so they need no `aria-label`.
- **WAI-ARIA Patterns:**
  - Fiscal year `<select>` controls carry explicit Thai `aria-label` attributes (`เลือกปีงบประมาณ` on Dashboard, `เลือกปีงบประมาณที่จะซิงก์` on Sync Console), while accompanying `Calendar` and `Clock` icons are marked `aria-hidden="true"`.
  - `TambonMultiSelect` uses the disclosure pattern (`aria-expanded`, `role="group"`, Escape-to-close, click-outside-to-close, auto-focus first checkbox).
  - `Terminal` uses `role="log"` with line-count `aria-label` and intentionally omits `aria-live` to avoid screen-reader spam (top-level status is announced via Sonner toasts).
  - Comparison charts expose `role="img"` and textual `aria-label` summaries; heatmap cells expose keyboard focus (`tabIndex={0}`) and full Thai `aria-label` counts.
- **Reduced Motion:**
  - Loading spinners apply `animate-spin motion-reduce:animate-none` (`header.tsx`, `sync-console-page.tsx`, the Excel export buttons).
  - `useAnimatedLogs` (`src/client/hooks/use-animated-logs.ts`) checks `window.matchMedia('(prefers-reduced-motion: reduce)').matches` and reveals all terminal log entries immediately without staggered timers when reduced motion is preferred.
