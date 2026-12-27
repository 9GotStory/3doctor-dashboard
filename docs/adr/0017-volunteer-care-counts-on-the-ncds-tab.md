# ADR-0017: Aggregate Volunteer-Care Counts on the NCDs Tab

- **Status:** Accepted
- **Date:** 2026-12-25
- **Scope:** Dashboard API (`src/worker/`), NCDs tab (`src/client/`), Privacy
- **Related:** [ADR-0008](0008-personal-registry-and-four-tier-rbac.md), [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), [ADR-0013](0013-personal-analytics-and-elderly-unit-resolution.md), [ADR-0016](0016-pace-concept-and-visual-language.md), [Issue #84](https://github.com/9GotStory/3doctor-dashboard/issues/84), [Issue #85](https://github.com/9GotStory/3doctor-dashboard/issues/85), [Issue #86](https://github.com/9GotStory/3doctor-dashboard/issues/86), [Issue #99](https://github.com/9GotStory/3doctor-dashboard/issues/99)
- **Amended by:** [ADR-0028](0028-two-forms-of-every-report-tab.md) (decision 3: the NCDs tab lists อสม. again when one service unit is on view) and [ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md) (decisions 2 and 3: the rules of matching)

---

## Context

The NCDs report names no village and gives no denominator. "Citizens screened" is a bare count, so the page cannot say whether an อสม. has reached two people out of three or two out of thirty.

The 3-doctor registry (`personal_records`) records หมอคนที่ 1 for each citizen. That is the อสม. who looks after them. It therefore holds both missing facts: how many people an อสม. looks after, and in which village.

ADR-0008 keeps the registry district-only and off the dashboard at `/`. The PO approved an NCDs design on 2026-12-24 that needs counts from it.

## Decision

1. **Counts only.** The NCDs tab may show counts taken from the registry, per อสม., village, service unit and district: people looked after, those aged 35–59 and 60 and over, people with a recorded chronic disease, homebound or bedridden elderly, and อสค. members. It may also show the อสม.'s main village. No citizen name, national ID, address or registry row leaves the Worker.
2. **Matching.** An อสม. is matched by prefix and name with the spaces removed, inside one service unit. The unit of a citizen is the unit that owns their village, because `hospcode` is blank for some people. People who live in another unit's village are not counted.
3. **Unmatched อสม. are never dropped.** An อสม. who is not found has no counts and no village, and is shown as "ยังระบุหมู่บ้านไม่ได้". Two อสม. of the same name in one unit cannot be told apart, so neither gets counts, whatever filter is on. Both cases stay in every total. (The NCDs tab has no volunteer list since 2026-12-25, by PO decision.)
4. **Main village.** It is the village of the unit where most of the อสม.'s people live.
5. **Age follows the source system.** It is the calendar year in which the fiscal year starts, minus the birth year. For fiscal year 2570 that is 2569 minus the birth year.
6. **Freshness.** The counts describe the registry as of its last refresh, whichever fiscal year is on view. The response carries that date.
7. **Scope.** Every count is filtered by `resolveUserAccessScope()`. A user without an active unit receives nothing.
8. **Who sees the counts.** `SUPER_ADMIN` and `ADMIN` see the district. `UNIT_ADMIN` sees their own units (PO, 2026-12-24): a unit administrator already reads this data in full in the source system, thaiphc.moph, so the counts expose nothing new. `STAFF` sees its own units too (PO, 2026-12-25): อสม. hold no account here, so `STAFF` means service-unit staff only.
9. **Page boundary.** A report tab uses its own report and the อสม. data. Comparison between reports belongs to the Overview tab.
10. **Computed per request.** `GET /api/ncds?care=1` adds the counts. The grouping query took about 110 ms and read about 70,000 rows on the Production registry (some 32,000 people) on 2026-12-25. (ADR-0018 later extended the query; it then took about 400 ms for the same number of rows.) It runs only when the page asks for it, and if it fails the NCDs rows still load. `careStatus` tells a failed read from an empty registry.

Who reads names on the report pages is a separate decision, tracked in Issue #99. This record covers only what the NCDs tab takes from the registry.

## Alternatives Considered

- **A summary table filled at each refresh:** faster to read, but it has to be rebuilt after a registry refresh, a village reassignment and each new fiscal year, and it shows wrong counts whenever one of these is missed. Reopen this if the registry or the traffic grows enough to matter.
- **Joining citizens to villages before grouping:** the same result in about 440 ms. Rejected.
- **Matching by name across the district:** finds a few more อสม., but mixes up people of the same name in two units. Rejected.
- **Opening `/personal` to unit users:** exposes citizens' details that this page does not need. Rejected.

## Consequences

### Positive
- The report gets a denominator and a village level without a new data source.
- Volunteer counts stay the same as before, matched or not.

### Negative / Trade-offs
- A changed prefix or surname leaves an อสม. unmatched until both sources agree.
- When a past fiscal year is on view, the counts still describe today's registry.
- Chronic disease is recorded for a minority of citizens. The figure is "recorded", never a prevalence.

### Invariants & Guardrails
- Never return a citizen's name, national ID, address or registry row from a dashboard endpoint.
- Never add a registry-derived column to an Excel export of the NCDs tab.
- Show missing counts as missing, never as 0.
- `/personal` and `/api/personal/*` stay district-only. To challenge this:
  > _Contradicts ADR-0017 (aggregate volunteer-care counts), but worth reopening because…_
