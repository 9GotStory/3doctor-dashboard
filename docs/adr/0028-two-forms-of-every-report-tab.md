# ADR-0028: Two Forms of Every Report Tab

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** Report tabs of the Dashboard (`src/client/`), their endpoints and downloads (`src/worker/routes/dashboard.ts`), Privacy
- **Amends:** [ADR-0017](0017-volunteer-care-counts-on-the-ncds-tab.md) (decision 3: the NCDs tab has no list of อสม.), [ADR-0018](0018-carb-tab-figures.md) (decision 2: no entry per อสม. on the นับคาร์บ tab), [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md) ("a tab that shows totals only stays that way"), [ADR-0020](0020-elderly-tab-definitions-and-person-level-registry-use.md) (decision 13 as amended: the page never names an อสม. who recorded the same result for everyone), and [ADR-0026](0026-overview-of-one-service-unit.md) (decision 2: the only list across jobs; decision 3: no advice)
- **Related:** [ADR-0016](0016-pace-concept-and-visual-language.md), [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md), [ADR-0027](0027-keep-every-column-the-source-sends.md), [ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md)

---

## Context

The PO set a direction for the whole site on 2026-12-27. The pages have two forms: one that gives the overview, and one that is specific. Staff use the specific form to follow up the work and to see who lacks what. It must show the name and what that person has to do next, so that nobody has to work it out.

Numbers alone make a dashboard. This site is also a way to follow up work, so it needs names.

Today a single service unit sees `4 จาก 6` for an อสม. and has to find the two missing items elsewhere. The PO had the lists per อสม. removed from the NCDs and นับคาร์บ tabs on 2026-12-25, and ADR-0026 gave advice no place. This record reverses those decisions of the same PO.

## Decision

1. **Two forms on every report tab.** The `รูปแบบภาพรวม` shows several service units side by side. The `รูปแบบเฉพาะเจาะจง` shows one service unit. The number of units on view decides, not the role: the district office sees the same page as the unit when it chooses that unit. A page never shows the name of a form.
   _In force since #201: one unit is on view when exactly one is chosen, when the reader has one, or when the chosen tambons leave one with rows in the report of the tab. The district office and rows without a service unit never count. The rule is `getUnitOnView()` in `src/client/lib/unit-on-view.ts`, and no tab has one of its own._
2. **The overview form loses nothing.** Every figure, chart and list that a tab shows today with several units on view stays. The specific form is what one unit on view adds.
3. **The specific form names people.** It names the อสม. and the people of the unit, says what each has not done yet, and gives the `ขั้นต่อไป`.
4. **Each tab has its own question.**

   | Tab | The specific form answers | It shows |
   | --- | --- | --- |
   | ภาพรวม | Whom to talk to first | One row per อสม. with the three jobs and the next step of each |
   | 5 บทบาท NCDs, นับคาร์บ | Who has not done this item | The อสม. who lack a chosen item; an opened row shows every column of the source row |
   | คัดกรองผู้สูงอายุ | Whom to screen, and which results to review | The อสม. with the names of their people still waiting; the อสม. who recorded the same result for everyone |

5. **ขั้นต่อไป.** It is what the data shows and nothing else: the first NCDs item not done, in the order of the source; the นับคาร์บ item not done; the people still waiting under the name of the อสม., with the priority groups first. It never states a cause and never says how to record something in the source system. The notes say that staff may have recorded the work, and that a name may be spelled in two ways.
6. **"Missing" means work of the three jobs.** Gaps in the registry (a person without three doctors, an elderly person without a dependency group, a person aged 60 or over on neither list) would open registry rows to unit users. That is a round of its own, and [ADR-0008](0008-personal-registry-and-four-tier-rbac.md) stands until then.
7. **อสม. who recorded the same result for everyone are named** in the specific form of the elderly tab, for those who screened five people or more. Their next step reads `ทบทวนผลร่วมกับ อสม.` No word and no colour calls such a record a fault.
8. **Downloads.** The lists of the NCDs, นับคาร์บ and elderly tabs can be taken out as Excel files with names, the missing items and the next step, so that staff can hand them to อสม. The files of the `ภาพรวม` tab stay totals only.
9. **A fiscal year that has ended** shows the names and what was not done, with `ไม่ได้ทำ` in place of `ยังไม่ได้ทำ`. It shows no next step.
10. **Display only.** Staff record nothing here: no note, no tick for "followed up", no assignment.
11. **The first day an item was done.** From the release of this work the system records, for each อสม. and each item, the first day on which a sync saw it done. The sync writes it; nobody enters it. Showing it is a later issue.
12. **The phone number of an อสม.** from the ทะเบียน อสม. is shown in the specific form and in the downloads of the job tabs, for the units of the reader. No other column of that list is shown, apart from name and village.
13. **What cannot be matched inside one job** is named in the specific form of that tab: a person waiting whose อสม. matches nobody, and two อสม. of one name who cannot be told apart, with the words that nothing needs correcting. Where the two source systems do not agree, the tab shows one line with a count and a link to `ตรวจสอบข้อมูล` ([ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md)).
14. **A mockup first.** Each tab gets a mockup and the PO's Design Approval before it is built.
    _Exception, decided by the PO on 2026-12-27 (#203): `ภาพรวม` has no mockup, because its list of อสม. exists and only its rows gain text. The words are approved first, and the page itself is approved on Staging._

Who reads which name is unchanged: Service-Unit Scoping limits the rows, and `masksReportNames()` alone decides on masking (ADR-0019).

## Alternatives Considered

- **Names only on the ภาพรวม of one unit (ADR-0026):** the unit knows who is behind, and still has to find out in what. Rejected.
- **The same list of อสม. on every tab:** staff would read one list four times. Each tab answers one question instead.
- **A tick or a note for staff:** it would make this system a second place where work is recorded. The PO decided that it only displays.
- **Written advice:** the system knows what is missing and not why. A guessed reason would blame an อสม. whose work staff recorded.

## Consequences

### Positive
- A unit sees whom to talk to and about what, without opening the source system.
- The district office sees exactly what a unit sees.

### Negative / Trade-offs
- More endpoints return names. Each needs the tests of the elderly lists: no role receives a name outside its scope.
- A name spelled in two ways, or work that staff recorded, now shows as "not done" next to a name. ADR-0029 reduces the first case; the notes state both.
  _Since #203 a name that is missing from one of the two reports reads `ไม่มีชื่อในรายงาน`; see In force._
- The record of first days is the first table of this system's own that names a person. It follows the retention and the scoping of the reports.
- Diabetes counts stay per unit and stage (ADR-0018). A list per อสม. on the นับคาร์บ tab never carries them.
- Three decisions of 2026-12-25 and 2026-12-27 are reversed within days. Pages built on them (#89, #96, #106, #174) change again.

### In force
- Decisions 3, 5 and 9 on `ภาพรวม` since #203. Its elderly step is the number of people waiting; the names, the priority groups and decision 7 come with the elderly tab. The rules are in `src/shared/next-step.ts` and `isBudgetYearEnded()`, the words in `src/client/features/report/next-step.ts`; the other tabs use the same two files.
- Two อสม. of one name get neither missing items nor a next step, because nobody can tell whose they are. A name that is on only one of the two reports reads `ไม่มีชื่อในรายงาน` for the other job, not `0 จาก 2`. The PO approved both on 2026-12-27.
- Decision 11 since #200, in the table `volunteer_item_first_done` (`migrations/0016_volunteer_item_first_done.sql`). An entry belongs to a name in a service unit, so an อสม. whose name or unit changes, in the source or because a unit is renamed, closed or placed again here, gets new entries with the day of that sync, not marked as done before. The older entries stay, so a page that shows the day has to look for the name in other units first. The same holds for an อสม. who joins the file later with items already done. `sync_meta.items_recorded_since` holds the day on which recording of a job and year began. No endpoint returns either.

### Invariants & Guardrails
- Never return a name from an endpoint without Service-Unit Scoping.
- Never remove a figure or a list from the overview form to make room for the specific form.
- Never state why an item is not done.
- Never add a field in which staff record something.
- Never put a name into a file of the `ภาพรวม` tab. To challenge this record:
  > _Contradicts ADR-0028 (two forms of every report tab), but worth reopening because…_
