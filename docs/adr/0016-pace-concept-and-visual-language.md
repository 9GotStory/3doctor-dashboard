# ADR-0016: Pace Against the Fiscal Year and the New Visual Language

- **Status:** Accepted
- **Date:** 2026-12-25
- **Scope:** Frontend (`src/client/`), dashboard responses (`src/worker/`)
- **Related:** [ADR-0010](0010-dashboard-unit-analytics-and-executive-overview.md), [ADR-0012](0012-yoy-comparison-and-unit-progress-snapshots.md), [Issue #77](https://github.com/9GotStory/3doctor-dashboard/issues/77), [Issue #80](https://github.com/9GotStory/3doctor-dashboard/issues/80)

---

## Context

The Overview tab shows three averages and a heatmap. It does not answer the question that สสอ.สอง asks every week: is each job keeping pace with the fiscal year, and which service unit needs a follow-up? An average of 20% is good in November and poor in August, and the page gives no way to tell.

No official target exists for these jobs. The heatmap, the red/green year-on-year deltas and the `≥ 80%` / `50–79%` / `< 50%` colours all imply a pass mark that nobody has set. The year-on-year deltas also compare a part-year with a full year.

The PO approved a new Overview design on 2026-12-24. Later pages follow it, so the ideas are recorded here before any UI code.

## Decision

This replaces the KPI cards and heatmap of ADR-0010 and the year-on-year deltas of ADR-0012 on the Overview tab. Their queries, scoping, snapshots and trend chart stay.

1. **Pace is the reference.** Progress of each job is compared with the elapsed share of the fiscal year, from 1 October to 30 September in Asia/Bangkok, counting today as elapsed. A job at or above that share is "คืบหน้าเร็วกว่าเวลาที่ผ่านไป"; below it, "ช้ากว่า". A past fiscal year is fully elapsed, so its pages show results without a pace verdict.
2. **Pace is an aid, not a target.** It assumes that work is spread evenly over the year. The page says so next to the chart, and no export or message calls it a target or a pass mark.
3. **No status colours.** The new surfaces do not use red, green or graded colour to judge a unit. Position against the "today" line carries the message. One indigo hue shows work done; one amber is reserved for "today" and is used for nothing else.
4. **สสอ.สอง is not a service-unit row.** It organises and monitors the work and has no villages or population. It does not appear in unit lists, filters, charts, tables or exports on `/`. It stays in `/admin`. _Amended 2026-12-26 ([Issue #125](https://github.com/9GotStory/3doctor-dashboard/issues/125)):_ `/admin` does not list it either, and it cannot be the unit of an account. A volunteer whose source record names the office is counted at the district hospital (รพ.สอง), or as unmapped when there is not exactly one active district hospital. Rows stored under the office code before this rule count as unmapped until their dataset is resolved again.
5. **Missing data is never zero.** The page says "ไม่มีข้อมูล", and a job without data takes no part in the verdict (#78).
6. **One typeface, 14px minimum.** IBM Plex Sans Thai Looped is used throughout the new surfaces. Thai copy follows the rules in [GLOSSARY.md](../../GLOSSARY.md).

Pages that have not been redesigned keep the tokens in `DESIGN.md` §2.1–§2.4 until their own issue replaces them.

## Alternatives Considered

- **Fixed thresholds with red, amber and green:** quick to read, but they present an invented pass mark as official. Rejected.
- **Year-on-year deltas:** compare a part-year with a full year. The end of last year becomes a marker on the bar instead (#83).
- **Ranking service units by score:** hides how much work is left and invites comparison between units of very different size. Units are sorted and filtered by questions that lead to an action instead.
- **Treemap of the backlog:** rejected by the PO as hard to read.

## Consequences

### Positive
- The same figure reads correctly in any month of the year.
- A unit head sees the count of people left to follow up, not a grade.

### Negative / Trade-offs
- Work that is planned for one season looks behind or ahead outside that season.
- Two visual languages exist side by side until every page is redesigned.

### Invariants & Guardrails
- Do not colour a unit or a job by performance, and do not call pace a target.
- Do not use the amber "today" colour for anything else on a redesigned page.
- If an official target is published, record it in a new ADR before it replaces pace:
  > _Contradicts ADR-0016 (pace against the fiscal year), but worth reopening because…_
