# ADR-0021: Definitions for the Registry Analytics on `/personal`

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** Personal Registry API (`src/worker/repositories/personal*.ts`, `src/shared/personal-registry.ts`), `/personal` (`src/client/`), Privacy
- **Supersedes in part:** [ADR-0013](0013-personal-analytics-and-elderly-unit-resolution.md) §2.1: the grouping by `hospcode` (see decision 2), and since [Issue #116](https://github.com/9GotStory/3doctor-dashboard/issues/116) the endpoint `GET /api/personal/analytics` and its tab in §2.3. Also [ADR-0008](0008-personal-registry-and-four-tier-rbac.md) §2, the fallback to the raw `hospcode` as the name of a unit. Everything else in both stands.
- **Related:** [ADR-0014](0014-url-state-and-return-to-link.md), [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md), [ADR-0020](0020-elderly-tab-definitions-and-person-level-registry-use.md), [Issue #108](https://github.com/9GotStory/3doctor-dashboard/issues/108), [Issue #109](https://github.com/9GotStory/3doctor-dashboard/issues/109), [Issue #110](https://github.com/9GotStory/3doctor-dashboard/issues/110), [Issue #111](https://github.com/9GotStory/3doctor-dashboard/issues/111), [Issue #112](https://github.com/9GotStory/3doctor-dashboard/issues/112)

---

## Context

The PO approved a new design for `/personal` on 2026-12-25. It asks whether homebound and bedridden people have someone to look after them, where vulnerable people live, how the work of the three doctors is spread, and how complete the registry is.

The registry (`personal_records`) does not answer this alone:

- Some people have no unit code, and a few carry the code of a unit that does not look after their village.
- It has a birth year and no age, a house number and no household, and the name of an อสม. and no key for them.
- Most people have no recorded disease and no phone number. Whether a field is filled in depends more on the service unit than on the person.

## Decision

1. **What the registry is.** The people registered in the 3-doctor system. It is not the population of the district, and registration differs between units. Thai copy says "ในทะเบียน". The page never compares head counts of units as if they were populations.
2. **Service unit of a person.** In this order:
   1. The unit of the village, found by tambon and หมู่ in `villages`. `01` and `1` are the same หมู่.
   2. The unit with the unit code of the registry row (`hospcode`), only when the first step finds no unit.
   3. Nobody is dropped. A person without a unit stays in every total, in the last group, "ยังระบุหน่วยบริการไม่ได้".

   Only an active village and an active unit count, and the district office is never a unit. When the code and the village name different units, the village wins, and the data notes give the number of such people, in the cautions of ความครบถ้วน.
3. **Age.** The calendar year (พ.ศ.) of the latest list sync, minus the birth year. A birth year before 2400 or after that year is unknown, and the person is in no age band. The elderly tab counts from the calendar year in which the fiscal year starts (ADR-0020), so the two pages can differ by one year from January to September. The data notes say so.
4. **Household.** The active people with the same tambon, หมู่ and trimmed house number. A blank house number and the placeholders in `PLACEHOLDER_HOUSE_NUMBERS` (0 and 999) are no household, nor is an address without a หมู่. These people are left out of every household measure, and the data notes count them, on the tab that reads `population`. กลุ่มเปราะบาง counts the older people among them. A person whose details wait for a refresh keeps the last known address and still counts. A person whose details were never fetched has no address, so somebody can look alone until the first fetch is complete. The page shows that progress while it is incomplete.
5. **"อยู่คนเดียวตามทะเบียน".** The only person of a household. Relatives who are not registered may live there, so it is a list to check. Copy says "ตามทะเบียน" in the heading of a part or on the button itself (labels under such a heading may leave it out, #162) and never states as a fact that somebody lives alone.
6. **Homes.** Counted per household:
   - a homebound or bedridden person lives there and nobody is an อสค. member;
   - a homebound or bedridden person lives there and nobody is aged 15 to 59;
   - two or more homebound or bedridden people live there;
   - people aged 60 and over live there with children under 15, and nobody is aged 15 to 59.

   A home counts when somebody with details fetched lives there, and it is a home of a homebound or bedridden person when that person has details fetched. So it never counts without the person who makes it count. A home belongs to the unit and village of its members. The members can only have different units in a village that no unit looks after, and then the unit with the lowest code gets the home. A statement about the ages in a home needs the age of everybody in it: with one unknown age, the home is not counted as one without anybody aged 15 to 59, and an older person there does not count as living only with other older people.

   Some units have almost no อสค. member on record: fewer than 5% of their homes have one (`FEW_OSK_HOME_SHARE`). This share is our own choice and only decides when the page shows the caution. The page says that this may be missing data, and never that such a unit has no caregivers. For the same reason ความครบถ้วน does not count a home without an อสค. member as an incomplete field.

   That tab says that units record a field unevenly when one unit lacks it for at most 10% of its people and another for at least 90%. It says that units assess older people unevenly when the share of homebound and bedridden people in one unit is at least twice that in another. These numbers are our own choice and only decide when the page says so.
7. **Three doctors.** Complete when doctor 1, doctor 2 and doctor 3 all have a name. The page says that a gap sits in some units when a third of the units or fewer hold 80% of the people without that doctor, when at least half of the people of those units have no such doctor, and when the gap is at least 1% of the registry. These numbers are our own choice and only decide when the page advises to correct the records of a unit as a whole.
8. **Volunteer.** A name of doctor 1 within a tambon. Spaces in the name do not count. No official standard says how many people or households one อสม. should have, so the page compares and does not judge. A volunteer belongs to the unit where most of their people belong; on a tie, a unit comes before no unit, and then the lowest code. The list can be narrowed to those with 30 people, 15 households, or 1 or 2 homebound or bedridden people or more. These are points to look at, not limits. The page also says how many names of doctor 2 have 500 people or more, and how many of doctors 2 and 3 have fewer than 50, for the same purpose.
9. **Age of a volunteer.** The age of the active person in the registry of the same tambon whose prefix, first name and last name are the name of doctor 1, not counting spaces. If nobody fits, or several people of different ages fit, the age is unknown and never guessed. The page shows how many are unknown. The bands are under 40, 40–49, 50–59, 60–69, and 70 and over.
10. **Recorded disease.** A person has one when at least one of the disease groups is ticked. An empty list and "ไม่ทราบ / ไม่ระบุ" both mean not recorded. The share tells how complete the registry is. It is never shown as how common a disease is. The registry cannot tell a person without a disease from one whose disease is not recorded, and the page says so.
11. **Usable phone number.** Ten digits that start with 0, not counting hyphens and spaces.
12. **Aged 60 and over without a group.** Aged 60 or over, with details fetched, and with no dependency group or with "ไม่ระบุ / ไม่ใช่ผู้สูงอายุ".
13. **Names.** `/personal` names อสม., doctor 2 and doctor 3 in its analytics, because only district roles open the page. Citizens are named only in the list and the detail dialog. The national ID of a doctor stays in the detail dialog. National IDs that appear more than once are counted by their blind index, and nothing is decrypted.
14. **Links to a list.** Every figure that opens a list uses the filters of `GET /api/personal`, and the list holds as many people as the figure says. Figures count people with details fetched (ADR-0013), so such a link also carries `detailState=synced`. A link names an อสม. by an opaque key, made like `screenerHash` (ADR-0011) with a purpose of its own. A name never enters a URL.
15. **Filters.** They narrow each other. A value outside a fixed set is refused with 400. `tambon`, `status`, `oskStatus`, `disease` and `hospcode` are matched as they are, and a wrong value finds nobody. So a mistyped link never shows more people. `hospcode` is in existing links (ADR-0014). It takes the unit's 9-digit code, or the unit's own code when it has none, and finds the people of the resolved unit. A code that no unit has finds the people who carry it. `__UNASSIGNED__` finds the last group of decision 2. A filter for a missing doctor, phone number, unit code or dependency group leaves out people whose details wait to be fetched.

16. **Totals of a filtered list.** `GET /api/personal/totals` takes the filters of the list and answers with the number of people per service unit and per village ([Issue #117](https://github.com/9GotStory/3doctor-dashboard/issues/117)). The Excel summary of ทะเบียนรายชื่อ is made from it. The file names the filters, but never the search text, which can hold a name or a national ID.
17. **One request, one audit entry.** Each `GET /api/personal/:personalId` writes `VIEW_PERSONAL_DETAIL`. The page sends one each time the dialog opens. It does not send another by itself after a failure, when the window gets the focus back or when the connection returns, and it does not keep an answer for the next opening.

## Measurements

Synthetic registry of 40,000 people in 85 villages on a workstation, one request each. D1 in production is slower.

| Read | Database time | Rows read |
| --- | --- | --- |
| Count of the list without a filter | 3 ms | 40,000 |
| Count with the unit, age or phone filter | 28–34 ms | 40,000 |
| Count with a household filter | 118–147 ms | 168,000–200,000 |
| Count with the อสม. filter, without finding the name | 42 ms | 40,000 |

A page of the list with a household filter took about 0.25 s from start to end, and with the อสม. filter about 0.2 s.

The figures of the tabs, measured the same way, best of six requests. Start to end includes the work in the Worker.

| Read | Start to end | Rows read |
| --- | --- | --- |
| `GET /api/personal/vulnerable` | 0.4 s | 80,000 |
| `GET /api/personal/population` | 0.4 s | 80,000 |
| `GET /api/personal/doctors` | 1.1 s | 320,000 |
| `GET /api/personal/volunteers` | 0.7 s | 160,000 |
| `GET /api/personal/completeness` | 0.5 s | 200,000 |

Each is for one tab, read when that tab opens. กลุ่มเปราะบาง is the first tab ([Issue #113](https://github.com/9GotStory/3doctor-dashboard/issues/113)), so a bare `/personal` reads `vulnerable` beside the summary. ประชากรในทะเบียน reads `population` ([Issue #114](https://github.com/9GotStory/3doctor-dashboard/issues/114)). 3 หมอและ อสม. reads `doctors`, and `volunteers` when its list is shown ([Issue #115](https://github.com/9GotStory/3doctor-dashboard/issues/115)). ความครบถ้วน reads `completeness` ([Issue #116](https://github.com/9GotStory/3doctor-dashboard/issues/116)). That tab replaced the former analytics tab, and `GET /api/personal/analytics` is gone with it.

## Alternatives Considered

- **One summary of the figures, computed when a refresh ends:** the tabs would open at once, and it needs a migration and a rule for what makes a summary out of date, such as a village moved to another unit in `/admin`. The measured cost does not justify it for a page that a few district users open. Reopen this if production shows otherwise.
- **A household flag on each person, set when a refresh ends:** a household filter would read as little as the others. It needs a migration, writes to every person after each refresh, and is wrong between a change and the end of a refresh. The measured cost does not justify it for a page that a few district users open. Reopen this if production shows otherwise.
- **The unit code first and the village second:** keeps the figures of today. It leaves the whole population of one unit without a unit, because that unit has no codes on record. Rejected.
- **Age from the fiscal year, as on the elderly tab:** the registry has no fiscal year. Rejected.
- **Leaving out people without a unit:** hides them from the people who should correct the source. Rejected.

## Consequences

### Positive
- A figure and the list behind it use one definition.
- Nobody is missing from the figures of a unit because the source has no unit code for them.

### Negative / Trade-offs
- An old link with `hospcode` can show more or fewer people than on the day it was shared.
- Two อสม. with the same name in one tambon count as one.
- An อสม. who works in two tambons counts as two.
- Unit codes that no unit has are no longer in the unit filter. No page lists them since [Issue #126](https://github.com/9GotStory/3doctor-dashboard/issues/126).

### Invariants & Guardrails
- Never return the name of a citizen or any national ID from an endpoint under `/api/personal` that returns figures. Only the list and the detail dialog have them.
- Never open `/api/personal/*` to a role below `ADMIN`.
- Never link a figure to the list without `detailState=synced`. Without it, the list also shows people whose details wait for a refresh.
- Never resolve a unit by a rule other than decision 2 on `/personal`. To challenge this:
  > _Contradicts ADR-0021 (registry analytics definitions), but worth reopening because…_
