# ADR-0023: Source Data Is Read-Only, and Unit Scope of Screening Results

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** Ownership of data (`/admin`, `scripts/seed-song-areas-from-thaiphc.mjs`), Dashboard API and unit resolution (`src/worker/repositories/`, `src/worker/services/unit-resolution.ts`), RBAC scoping
- **Supersedes in part:** [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md) (section 3: editing of service units and villages in `/admin`; section 2: the tambon condition on `elderly_ok_records`, and the order of steps for `ELDERLY_OK`), and [ADR-0013](0013-personal-analytics-and-elderly-unit-resolution.md) (section 2.4: the order of steps)
- **Related:** [ADR-0018](0018-carb-tab-figures.md), [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md), [ADR-0020](0020-elderly-tab-definitions-and-person-level-registry-use.md), [ADR-0021](0021-registry-analytics-definitions.md), [Issue #119](https://github.com/9GotStory/3doctor-dashboard/issues/119), [Issue #120](https://github.com/9GotStory/3doctor-dashboard/issues/120), [Issue #121](https://github.com/9GotStory/3doctor-dashboard/issues/121), [Issue #126](https://github.com/9GotStory/3doctor-dashboard/issues/126)

---

## Context

The PO decided on 2026-12-25 that this system reads data and does not own it. `/admin` contradicts this: it can edit service units and villages that are imported from thaiphc. The next import overwrites an edited unit, but keeps an edited unit of a village, so that village differs from thaiphc for good.

The PO also decided that a service unit must see all its own data, or it cannot follow up. Two things hide screening results from unit users:

- A screened row counts for a unit user only if its tambon is one of the tambons of the unit. That tambon comes from the source file. It can differ from the tambon of the person's village, so it does not show which unit a row belongs to.
- A row has no unit when its screener cannot be matched. Only district users see such a row.

On 2026-12-25 this hid 152 of 7,358 screened rows of fiscal year 2570 from every unit user: 133 because of the tambon and 19 without a unit. For 2569 it was 221 rows, for 2568 1,062.

## Decision

### 1. Source data is read-only

1. **Owners.**

   | Owner | Data |
   | --- | --- |
   | thaiphc | subdistricts, service units, villages, the unit of each village |
   | 3-doctor system | 5 บทบาท NCDs, นับคาร์บ, the elderly lists, the population registry |
   | this system | accounts, the audit log, daily and weekly snapshots, the first day each item was seen done ([ADR-0028](0028-two-forms-of-every-report-tab.md), since #200) |

2. A page may say that data is missing or does not match, and in which system to correct it. It offers no field to correct it here.
3. An import from thaiphc always wins, including the unit of a village.

[Issue #126](https://github.com/9GotStory/3doctor-dashboard/issues/126) removed the edit forms and their endpoints. Two rules of the import follow from this:

- A unit that thaiphc no longer has is switched off, not deleted, because stored rows and accounts name it. It is switched on again when thaiphc has it again. A village is removed, because only its number and tambon are used and thaiphc may give them to another one.
- `--apply` runs only the SQL file of a dry run, and only if a new comparison gives the same file.
  _Amended by [ADR-0030](0030-the-worker-reads-thaiphc.md): the Worker reads thaiphc every day and holds the changes that move rows between units._
- The import never writes the unit of a stored NCDs, นับคาร์บ or screening row. The sync decides that, by one set of rules. A second copy of them in the import had already drifted: it would have given rows back to สสอ.สอง (#79).

### 2. Unit scope of screening results

1. **Unit users read `elderly_ok_records` by `unit_code` alone.** `ncds_records`, `carb_records` and `elderly_wait_records` keep both conditions, tambon and unit.
2. **Access still depends on the unit.** A unit user never receives a row of another unit. A user without an active unit receives nothing. A row with a blank unit stays with the district roles.
3. **A chosen tambon narrows.** It applies to screened rows as to the others and never adds a row. The tambons offered to a unit user include those of their screened rows.
4. **Matching reads whole tambons.** To match people (ADR-0020, decision 2) the Worker also reads the tambons that the screened rows of the unit name. The rows of other units in them serve matching only.

### 3. The unit of a screened row

The first step that gives a unit wins:

1. The screener as an อสม. in NCDs: name and tambon, then the name if only one unit of the district has it.
2. The screener as หมอคนที่ 1 in the registry, by the same two rules.
3. **The village of the screened person in the registry (new):** the unit of the village, for the same name without spaces in the same tambon, and only when everyone of that name there has the same unit. Someone of that name in a village without a unit makes the step give nothing.
4. The only unit of the tambon.

_Amended by [ADR-0027](0027-keep-every-column-the-source-sends.md), decision 10: the village in the file comes before the village of the person in the registry._

_Amended by [ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md), decision 1: in step 3 the digits of the national ID, the birth year and the birth date also tell who the person is. Everyone who still fits must have the same unit._

Otherwise the unit stays blank. A screener known in two units is ambiguous. NCDs decides this before the registry is asked, because the registry can hold only one of the two. An ambiguous screener goes to step 3 and never to step 4, which would be a guess.

## Alternatives Considered

- **Correcting the tambon of a screened row:** the source would be changed here, against part 1. Rejected.
- **Dropping the tambon condition on all four datasets:** the other three take their unit from the record itself or from the village, so nothing is hidden there. Rejected until a case shows otherwise.
- **The village before the screener:** the registry shows today's address and the screener shows who did the work. Rejected.
- **The birth year in step 3, as ADR-0020 uses it:** stricter, and a mistake needs a namesake in the same tambon whose screener is unknown too. Two namesakes in two units already stay blank. Reopen this if a unit reports a person who is not theirs. _Adopted by [ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md), decision 1, so that people are matched by one set of rules._

## Consequences

### Positive
- The overview, the elderly tab, its list and the daily snapshots count the same rows for a unit.
- By the count of 2026-12-25, 4 rows of 2570, 3 of 2569 and 7 of 2568 would still have no unit.

### Negative / Trade-offs
- Stored rows keep their unit until a Forced Re-Resolve (`docs/deployment.md`, section 7.1). The runbook leaves out years before 2569, because the registry shows present affiliations. Their rows gain from part 2 without it. The PO decides whether to include them.
- Matching people within one tambon (ADR-0020) misses a person whose tambon differs between the list and the registry. Such a person is in every total, but without village, dependency group or sex, and the registry counts them as on neither list.
- A read of screened rows for a unit user can cover the whole run, about 7,000 rows for one year, where it covered one or two tambons. On a synthetic database of similar size this took 2.2 ms in place of 0.5 ms. The final counts of past years read only the rows of the unit, from an index.
- Step 3 reads the registry once for each chunk of 250 rows that has a screener without a match, about 0.1 s each on the same database. Step 2 already did so. No request of a reader pays for it.
- After an area import that changed something, stored rows keep their unit until a Forced Re-Resolve (`docs/deployment.md`, section 7.2). Only the waiting list and the tambons of accounts follow at once.
- The unit of a village comes from its active อสม. in thaiphc, so a village without one loses its unit. The dry run lists it.
- Under a tambon that only screened rows name, the other figures are empty. The trend is empty too, because a snapshot holds whole units.

### Invariants & Guardrails
- Never add a form that changes data of thaiphc or the 3-doctor system.
- Never read `elderly_ok_records` for a unit user without the filter on `unit_code`.
- Never let a tambon, a name or a village give access. They only help to find the unit when a row is stored.
- Never assign a unit when two units fit. To challenge this:
  > _Contradicts ADR-0023 (source data and unit scope), but worth reopening because…_
