# ADR-0025: Jobs Started per อสม. on the Overview Tab

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** Overview tab (`การเริ่มงานของ อสม.`), `GET /api/dashboard/volunteers-started`
- **Amended by:** [ADR-0026](0026-overview-of-one-service-unit.md) (decision 6, when one service unit is on view) and [ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md) (decisions 3 and 4: the rules of matching)
- **Related:** [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), [ADR-0017](0017-volunteer-care-counts-on-the-ncds-tab.md), [ADR-0020](0020-elderly-tab-definitions-and-person-level-registry-use.md), [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md), [Issue #168](https://github.com/9GotStory/3doctor-dashboard/issues/168)

---

## Context

Each report tab counts the อสม. of its own job, and joins with nothing but the registry. No page could say that the same อสม. are behind in all three jobs, or how many elderly people wait with them.

A comparison across jobs belongs on the Overview tab only. The PO approved a sample of the section on 2026-12-26.

## Decision

1. **Measure.** The number of the three jobs that an อสม. has started in the fiscal year: 5 บทบาท NCDs (any of the six items done), นับคาร์บ (either item done), and elderly screening (at least one person screened under their name).
2. **Who counts as an อสม.** Everyone on the NCDs or the นับคาร์บ report. A screener on neither is not counted, because staff screen people too.
3. **Identity.** Name without prefix or spaces inside one service unit; without a service unit, inside one tambon.
4. **Two of one name.** The reports are joined by name only, so work of either counts for both, and nobody is shown as not started by mistake. ADR-0020 tells them apart by prefix, which the elderly lists do not always give. People waiting under that name are given to neither.
5. **People waiting** are split by the jobs that their อสม. has started. Those who cannot be matched to one อสม. of the area on view are counted apart, so the parts add up to the total of the tab.
6. **Counts only.** The response holds no name. The page links to the list of อสม. who have not started on the elderly tab, which follows ADR-0019. That list is about one job and knows an อสม. only from the elderly lists, so its length differs from the group shown here.
7. **Scope.** The rules of `GET /api/dashboard/overview`. A chosen tambon narrows both counts, so a person waiting with an อสม. of another tambon is not matched. The screened rows of the reader's units are read for every tambon, only to tell whether an อสม. has started.
8. **All three or nothing.** Without data of all three jobs for the year, `total` is `null` and the page says so in one sentence.
9. **Computed per request**, from its own endpoint, so a failure leaves the rest of the tab working.

## Consequences

- When staff record a screening in place of the อสม., that อสม. can look like they have not started. The notes of the page say so.
- An อสม. on one of the two reports only is counted here, so the total can differ from the total of either job.
- A name spelled in two ways is counted as not matched.
- One request reads the current rows of all four datasets, about 16,000 on 2026-12-26.
- The Overview tab shows to readers of two service units or more, so staff of a single unit do not see the section.
