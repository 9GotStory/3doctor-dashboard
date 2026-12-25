# ADR-0018: Registry Counts, Population Base and Year-on-Year Matching on the นับคาร์บ Tab

- **Status:** Accepted
- **Date:** 2026-12-25
- **Scope:** Dashboard API (`src/worker/`), นับคาร์บ tab (`src/client/`), Privacy
- **Related:** [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), [ADR-0016](0016-pace-concept-and-visual-language.md), [ADR-0017](0017-volunteer-care-counts-on-the-ncds-tab.md), [Issue #91](https://github.com/9GotStory/3doctor-dashboard/issues/91), [Issue #92](https://github.com/9GotStory/3doctor-dashboard/issues/92), [Issue #93](https://github.com/9GotStory/3doctor-dashboard/issues/93)

---

## Context

The นับคาร์บ report has two statuses per อสม. "ดำเนินการสำเร็จ" is set from the first citizen counted, so the share of อสม. who are done says little about how much was done. The head count stands inside the status text. The report names no village, no target and no population.

The PO approved a new design on 2026-12-24. It compares the work with the people in care, the population of the area and the fiscal year before. On 2026-12-25 the PO took the list of อสม. and the advice on what each should do next out of the plan, as on the NCDs tab: the 3-doctor system already has them.

ADR-0017 allows registry counts on the NCDs tab only.

## Decision

1. **Same rules as ADR-0017.** The นับคาร์บ tab may show counts from the registry under the rules of ADR-0017 on matching, unmatched อสม., main village, freshness, scope and who sees them. The counts are people in care, people with recorded diabetes in care, and the population of an area.
2. **Totals only.** `GET /api/carb/summary` returns figures for the area on view, each service unit and each village. It returns no figure of a single อสม. and no name of an อสม. or a citizen. Diabetes counts are health data in small numbers, so they are given per unit and stage and never per อสม. or per village, and never enter an Excel export.
3. **Headline measure.** It is the number of citizens counted, summed from the status text, shown next to the share of อสม. A status that is done without a head count adds nothing to the sum, and such อสม. are counted apart.
4. **Comparison base.** It is ประชากรในพื้นที่รับผิดชอบ: the active registry rows in the villages of a service unit, with or without หมอคนที่ 1. The page calls it a base to compare with, never a target. If the PO supplies an official target, that figure replaces it.
5. **Year on year.** The Worker matches an อสม. with their own row of the fiscal year before by name without prefix or spaces, inside one tambon.
   - Nobody of that name last year: the อสม. is new this year.
   - More than one of that name in the tambon: the row of the same service unit is used if it is the only one there. Otherwise the อสม. counts as listed before, and is left out of comparisons with their own last year.
   - To decide this, the Worker reads the rows of the whole tambon. Rows outside the user's service units never enter a figure of last year's results.
6. **Page boundary.** The tab uses the นับคาร์บ report and the registry counts, and no figure from another report.
7. **Computed per request.** The registry query is the one of ADR-0017, extended with diabetes and with people who have no หมอคนที่ 1. On Production it took about 400 ms and read about 70,000 rows on 2026-12-25. If it fails, the report figures still load and `careStatus` says so.

## Alternatives Considered

- **Figures per อสม. in the response, added up in the browser:** needed only for the list, and it would send a diabetes count for each อสม. Rejected.
- **Matching the two years by service unit:** rows stored under the district office last year have no unit yet, so their อสม. would look new. Rejected.
- **A fixed number of citizens per อสม. as the base:** last year's results follow the population of each unit more closely. Rejected.

## Consequences

### Positive
- The page can tell late starters from people who are new, and a slow unit from a small one.
- The smallest data that the page needs leaves the Worker.

### Negative / Trade-offs
- Changing the tambon or unit filter asks the Worker again.
- An อสม. who moved to another tambon, or changed surname, looks new.
- The registry does not cover everyone, and coverage differs between units, so shares of the population can pass 100%.

### Invariants & Guardrails
- Never return a name, a national ID, a registry row or a figure of one อสม. from `GET /api/carb/summary`.
- Never call the population a target.
- Show missing figures as missing, never as 0. To challenge this:
  > _Contradicts ADR-0018 (นับคาร์บ figures), but worth reopening because…_
