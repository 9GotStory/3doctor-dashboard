# ADR-0020: Definitions and Person-Level Registry Use on the Elderly Screening Tab

- **Status:** Accepted
- **Date:** 2026-12-25
- **Scope:** Dashboard API (`src/worker/`, `src/shared/elderly-screening.ts`), คัดกรองผู้สูงอายุ tab (`src/client/`), Privacy
- **Amends:** [ADR-0008](0008-personal-registry-and-four-tier-rbac.md) (the registry stays off the dashboard at `/`), and [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md) (rows outside a unit user's scope are never read; see decision 2), both for this tab only
- **Related:** [ADR-0011](0011-lazy-elderly-wait-action-plan-and-paid-read-indexes.md), [ADR-0012](0012-yoy-comparison-and-unit-progress-snapshots.md), [ADR-0016](0016-pace-concept-and-visual-language.md), [ADR-0017](0017-volunteer-care-counts-on-the-ncds-tab.md), [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md), [Issue #98](https://github.com/9GotStory/3doctor-dashboard/issues/98), [Issue #101](https://github.com/9GotStory/3doctor-dashboard/issues/101), [Issue #102](https://github.com/9GotStory/3doctor-dashboard/issues/102), [Issue #103](https://github.com/9GotStory/3doctor-dashboard/issues/103)

---

## Context

The PO approved a new design for the คัดกรองผู้สูงอายุ tab on 2026-12-24 and 2026-12-25. It asks who should be screened first, which groups are screened less than others, and whether the recorded results need a review. The two source lists do not answer this alone:

- The waiting list gives an age and a หมู่. The screened list gives a birth year and no หมู่.
- Neither list has a person number that links it to the other list, to the year before or to the registry.
- The nine dimensions have numbers and no names.
- Only the 3-doctor registry (`personal_records`) knows the sex, the dependency group and, for screened people, the village.

ADR-0017 and ADR-0018 allow counts from the registry on two other tabs. This design needs fields of single people.

## Decision

1. **Age.** Age is the calendar year (พ.ศ.) in which the fiscal year starts, minus the birth year. The waiting list already states this age. The screened list and the registry use the same year, so for fiscal year 2570 that is 2569 minus the birth year. Age bands are five years wide from 60, with one open band from 90. People under 60 or without a usable birth year are counted apart.
2. **Same person.** Two rows are about the same person when the name without spaces and the tambon are equal and the birth years are at most one apart. An equal birth year beats one that is a year apart. The birth year is part of the rule because many repeated names in a tambon belong to different people. When one row has no birth year, name and tambon decide.
   - Against the registry: if more than one person fits, nobody is matched.
   - Against the year before: if more than one row fits, the row with most dimensions at risk counts. The result may come from another unit of the same tambon, because it is about a person on the reader's own list.
   - For a unit user the Worker therefore reads the rows of their whole tambon to match on. Only rows of their own units enter a total, a list or a name.
     _Amended by [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md): it also reads the tambons that the screened rows of their units name._
     _Amended by [ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md): the eight digits of the source-masked ID and the full birth date join the rule. The rules of matching are kept there._
3. **Unmatched people are never dropped.** They stay in every total. The page shows them as "ยังระบุหมู่บ้านไม่ได้" or "ไม่มีข้อมูลกลุ่ม".
4. **Repeated people.** Every list row counts once, as in the source. The notes of the page say how many rows repeat a person and how many people are on both lists. Inside one list the birth years must be equal.
5. **Registry fields of a person.** The tab may show, for a person on either list: dependency group, sex and village. Birth year and name are read to match and are not returned from the registry. No national ID, address, phone number, disease or any other registry field leaves the Worker. The PO decided this on 2026-12-24 for this tab only.
6. **Registry counts.** The tab may count the people aged 60 and over in the villages of a unit, and how many of them are on neither list.
7. **Nine dimensions.** Names and order are held once, in `ELDERLY_DIMENSIONS`. The source file carries numbers only, and the order did not come from the official screening guide. If the guide differs, the names change there. The list shows the result of each dimension of a person to everyone who sees the list. A value other than `เสี่ยง` and `ปกติ` is no result: it is in neither count of that dimension, and the notes say how many people have one.
8. **At risk.** A person is at risk when at least one dimension says `เสี่ยง`. The header groups are: still waiting, normal in every dimension, at risk in one or two, at risk in three or more. A row that the source summarises as at risk with no dimension at risk is in the normal group and is counted in the notes. A person with no dimension at risk and a dimension without a result is in no group and is never called normal; as a row of last year it counts as no result.
9. **Volunteer state.** An อสม. is identified by name without prefix or spaces inside one service unit. Where one unit has the same name under two prefixes, the prefix tells them apart. A row without a unit names nobody. Finished: nobody left waiting. Part-way: some screened and some waiting. Not started: nobody screened. People waiting without a named อสม. are counted apart.
10. **Priority groups.** Among people who still wait: at risk last year; aged 80 or over; ติดบ้าน or ติดเตียง. One person can be in several groups and is counted once in the sum.
11. **Villages.** A person belongs to the unit of their list row. Their village appears under that unit, also if another unit owns the village. The response keeps villages and units where nobody is on a list.
12. **Trend.** Coverage over time comes from `unit_progress_snapshots`. Only a day with a snapshot is a measured point. A line between or beyond points is drawn as an average or a projection, never as a measurement. Snapshots hold whole units, so there is no trend under a tambon filter.
13. **อสม. who recorded the same result for everyone.** Among อสม. who screened five people or more, the tab shows a histogram of the share recorded as at risk, the count per unit, and a named list. The list is for choosing records to review together with the service unit. No text or colour calls such a record an error or a fault. The histogram has twelve bins: 0%, ten steps of 10 points in between, and 100%. Names follow ADR-0019.
   _Amended 2026-12-25 ([Issue #106](https://github.com/9GotStory/3doctor-dashboard/issues/106)):_ the PO decided that the page shows the histogram and the count per unit only, as on the other report tabs. It never names such an อสม., and `GET /api/elderly/screeners` has no page.
   _Amended by [ADR-0028](0028-two-forms-of-every-report-tab.md), decision 7: these อสม. are named when one service unit is on view._
14. **Computed per request.** `GET /api/elderly/summary` and `GET /api/elderly/results` return counts, `GET /api/elderly/volunteers` one entry per อสม., `GET /api/elderly/screeners` the อสม. of decision 13, and `GET /api/elderly/people` a page of both lists. All five match people in the Worker.
15. **One list of people.** `GET /api/elderly/people` covers the screened and the waiting list together, because the filters on last year, age and dependency group need the matching of decision 2. Its filters use the same functions as the figures, so a list holds as many people as the figure it is opened from. Filters narrow each other and apply to screened people too, so a priority group is the filter together with the group ยังรอคัดกรอง. The filters on last year and on the dependency group find nobody when their source is missing, and the response says so. The village of a screened person also comes from the registry. Issue #103 asked for the dimension results in `/elderly/screened`; a second set of filters there would have had one release of use.
   _Amended 2026-12-26 ([Issue #107](https://github.com/9GotStory/3doctor-dashboard/issues/107)):_ the tab has one list of people. `GET /api/elderly/people/export` returns every person of a filtered list, with the same scope and filters, and for people waiting the row of their source list, so that the Excel file keeps the columns it had. `GET /api/elderly/volunteers` also counts the people waiting whose row names no อสม. or has no service unit (`withoutVolunteer`), because their work sheets must stay available. `GET /api/elderly/wait` stays for the work sheets. `GET /api/elderly`, `/elderly/screeners`, `/elderly/screened` and `/elderly/action-plan` have no page.
   _Amended by [ADR-0027](0027-keep-every-column-the-source-sends.md), decision 6: the village of a screened person comes from the file first and from the registry second._

## Measurements

Production, aggregates only, on 2026-12-25; the lists and the registry together give about 38,000 rows to match.

| Read | Database time | Rows read |
| --- | --- | --- |
| Screened lists of two years | 141 ms | 19,000 |
| Waiting list | 81 ms | 5,000 |
| Registry, aged 59 and over | 55 ms | 33,000 |
| Final counts of the two years before (screened lists) | 81 ms | 46,000 |

With synthetic data of the same size on a workstation, the summary took about 0.6 s from start to end and the volunteers about 0.4 s.

Matching with a join in SQL took between 0.1 s and 13 s, depending on whether SQLite could index the names. The slowest form read 200 million rows.

## Alternatives Considered

- **A summary table filled at each sync:** issue #102 prefers this over joins at request time. The reads are cheap once the matching leaves SQL, and a table would have to be rebuilt after either list, the registry, a village or a unit changes, and shows wrong counts whenever one of these is missed. It would also need one set of rows per unit and tambon filter. Reopen this if the lists or the traffic grow enough to matter.
- **Matching by name and tambon only:** simple, but it gives one person the health result of a namesake. Rejected.
- **Dropping people who cannot be matched:** makes groups look better covered than they are. Rejected.
- **Rates in the response:** the page already turns counts and the day of the year into a daily rate (ADR-0016, ADR-0018), so the response carries counts only.

## Consequences

### Positive
- The page can point to the people who should be screened first.
- One definition of age, risk and state serves every figure of the tab.

### Negative / Trade-offs
- A person who changed name or tambon looks new, and their row of last year looks like someone who left the list.
- When a past fiscal year is on view, dependency group and village still describe today's registry. _Amended by [ADR-0027](0027-keep-every-column-the-source-sends.md), decision 6: the village only where the file has no `หมู่ที่`._
- Every view of the tab reads the lists again.
- A `screenerHash` (ADR-0011) covers one spelling of a name. If the waiting list ever spells one อสม. in two ways, their work sheet holds the people of one spelling. No such case existed on 2026-12-25.
- The trend comes for the area on view. The trend of one unit needs a request with that unit as the filter.

### Invariants & Guardrails
- Never return a registry field other than dependency group, sex and village for a person.
- Never return a name from `GET /api/elderly/summary` or `GET /api/elderly/results`.
- Never use person-level registry data on another report tab.
- Show missing figures as missing, never as 0. To challenge this:
  > _Contradicts ADR-0020 (elderly tab definitions), but worth reopening because…_
