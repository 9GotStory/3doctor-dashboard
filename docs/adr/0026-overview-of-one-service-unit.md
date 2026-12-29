# ADR-0026: Overview of One Service Unit

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** Overview tab when one service unit is on view, the list of อสม. on it, and the อสม. filter of the elderly lists
- **Amends:** [ADR-0025](0025-jobs-started-per-volunteer-on-the-overview-tab.md) (decision 6: counts only; last consequence: readers of a single unit do not see the section) and [ADR-0010](0010-dashboard-unit-analytics-and-executive-overview.md) (§2.2: the name of the tab, and that it is hidden from readers of one unit)
- **Related:** [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), [ADR-0011](0011-lazy-elderly-wait-action-plan-and-paid-read-indexes.md), [ADR-0017](0017-volunteer-care-counts-on-the-ncds-tab.md), [ADR-0018](0018-carb-tab-figures.md), [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md), [ADR-0020](0020-elderly-tab-definitions-and-person-level-registry-use.md), [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)

---

## Context

The Overview tab opens only for readers of two service units or more. Staff of one unit land on the NCDs tab and never see their อสม. across the three jobs, although they are the ones who follow up with them.

Service units differ widely in the number of their อสม. and in the share who have started none of the three jobs. A count alone does not tell a unit whom to talk to.

The names of อสม. appear only on the elderly tab. The PO removed the lists per อสม. from the NCDs and นับคาร์บ tabs, because the 3-doctor system has them.

## Decision

The PO decided on 2026-12-27:

1. **One tab, two forms.** The tab is called `ภาพรวม` and opens for every reader. With several units on view it is the ภาพรวมอำเภอ of today. With one unit on view it is the ภาพรวมของหน่วยบริการ. The number of units on view decides, not the role, so the district office sees the same page as the unit when it chooses that unit. For a reader of one unit it is the first page.
2. **A list of อสม. by name.** It shows every อสม. of the unit with the three jobs side by side: NCDs items done of 6, นับคาร์บ items done of 2, and the elderly people screened of all under their name. This is the only list across jobs. The NCDs and นับคาร์บ tabs stay without one.
3. **No advice.** The list states what is done. It does not say what an อสม. should do next.
   _Decisions 2 and 3 amended by [ADR-0028](0028-two-forms-of-every-report-tab.md): every report tab names people when one service unit is on view, and the lists give the ขั้นต่อไป._
4. **Order.** Fewest jobs started first, then most people waiting. The reader can filter by the number of jobs started.
5. **Village.** The main village of an อสม. comes from the registry, by the matching of ADR-0017. The page uses nothing else from the registry: no count, no citizen. Without a match the cell is empty.
6. **No comparison with other units.** The page compares the unit with the elapsed time and with its own earlier year. It shows no rank and no district average.
7. **Two อสม. of one name** in the unit take one row that says their work cannot be told apart. The people waiting under that name count as not matched, as in ADR-0025.
   _Decisions 5 and 7 amended by [ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md): the ทะเบียน อสม. of thaiphc gives the village, and tells two อสม. of one name apart when the row has a หมู่ที่._
8. **People waiting without a matched อสม.** are stated in one line under the list, so the parts add up to the total of the page.
9. **From an อสม. to their people.** The elderly lists get a filter for one อสม., carried in the URL by the opaque `screenerHash` (ADR-0011). It is offered only for an อสม. who has people waiting.
10. **No download.** Overview files stay aggregate-only. Work sheets with names stay on the elderly tab.
11. **What goes.** With one unit on view the table of units and the talking points are not shown, because they repeat the bars above.
12. **Past years** use the same page. A year without data of all three jobs shows one sentence in place of the list. The village is always that of today, and the notes say so.

Who reads which name is unchanged: Service-Unit Scoping limits the rows, and `masksReportNames()` alone decides on masking (ADR-0019).

## Alternatives Considered

- **Counts only for a single unit too:** keeps ADR-0025 whole, but the unit would know that 23 อสม. have not started and not who. Rejected.
- **The lists per อสม. back on the NCDs and นับคาร์บ tabs:** three lists to compare by hand, and the PO removed them. Rejected.
- **A page of its own for units:** a second screen to maintain, and the district office would not see what the unit sees. Rejected.
- **The work sheet button in the new list:** less to build, but the reader must open a file to see the people. Rejected.
- **The village from the waiting list:** needs no registry, but an อสม. without anyone waiting would have none. Rejected.

## Consequences

- The Overview tab now returns names. A scoping mistake there would expose them, so its endpoint needs the same tests as the elderly lists: no role receives a name outside its scope.
- A link that staff of one unit shared from the NCDs tab before carries no tab, so it now opens on `ภาพรวม`. The URL cannot tell the two apart.
- A tambon with one service unit opens the form for one unit and names that unit. People of the tambon without a known unit are in the totals and not in the villages; the notes state how many.
  _Amended by [ADR-0028](0028-two-forms-of-every-report-tab.md), decision 1: so does a tambon where only one unit has rows._
- The registry gains one more use outside `/personal`: a village name on the Overview. `AGENTS.md` lists the exceptions and has to name this one when it is built.
- An อสม. is matched by name across four datasets. A name spelled in two ways shows as not started in one job; the notes say so.
  _Amended by [ADR-0028](0028-two-forms-of-every-report-tab.md), since #203: such a job reads `ไม่มีชื่อในรายงาน`. It still counts as not started in the bars and the filter._
- The link from an อสม. lists everyone under that name in the unit, whatever the spelling and the prefix, so that it holds as many people as the row. On the elderly tab, `ราย อสม.` still tells two people of one name apart by their prefix (ADR-0020, decision 9). Its work sheets have a token of their own, which does not open this list.
- Staff who record a screening for an อสม. make that อสม. look as if they have not started (ADR-0025).
- A check on Staging of this page reports counts only, because it lists names (ADR-0019).
