# ADR-0029: Matching of People and อสม., and the ตรวจสอบข้อมูล Page

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** Matching in the Worker (`src/worker/services/`, `src/shared/person-matching.ts`), the `ตรวจสอบข้อมูล` page and its endpoints, TH Sync Runner, Privacy
- **Amends:** [ADR-0017](0017-volunteer-care-counts-on-the-ncds-tab.md) (decisions 2 and 3: how an อสม. is matched), [ADR-0020](0020-elderly-tab-definitions-and-person-level-registry-use.md) (decision 2: same person; decision 9: how an อสม. is identified), [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md) (part 3, step 3: who is the person in the registry), [ADR-0025](0025-jobs-started-per-volunteer-on-the-overview-tab.md) (decisions 3 and 4: identity, two of one name), and [ADR-0026](0026-overview-of-one-service-unit.md) (decisions 5 and 7: village, two อสม. of one name). From now on the rules of matching live in this record, and those records point here.
- **Related:** [ADR-0008](0008-personal-registry-and-four-tier-rbac.md), [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md), [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md), [ADR-0027](0027-keep-every-column-the-source-sends.md), [ADR-0028](0028-two-forms-of-every-report-tab.md), [ADR-0030](0030-the-worker-reads-thaiphc.md)

---

## Context

The PO said on 2026-12-27 that matching people is central to this system, across the 3-doctor system and thaiphc.

No file carries a person number, so people and อสม. are matched by name. A name spelled in two ways makes an อสม. look as if they have not started, and two อสม. of one name in a unit cannot be told apart. The rules are spread over five records and differ in small ways.

Two things can make matching firmer:

- The elderly lists carry the source-masked ID, which [ADR-0027](0027-keep-every-column-the-source-sends.md) now stores. The registry shows the first nine digits of a national ID, so the eight can be compared without decrypting anything.
- thaiphc keeps the ทะเบียน อสม.: on 2026-12-27 it held 1,571 active อสม. of the district in 17 service units, each with a national ID, a village and a unit. The registry of the 3-doctor system stores the national ID of หมอคนที่ 1 as ciphertext. The two can be compared exactly. The NCDs and the นับคาร์บ report of fiscal year 2570 each held 1,571 rows in 17 units on the same day; the names have not been compared yet.

The PO also set a principle. This system reads from two source systems and changes nothing. Where they do not agree, it shows that, and staff correct the source until they agree. It does not say which system is right.

## Decision

### 1. The same person

For rows of the two elderly lists, the registry and the year before:

1. The name without spaces and the tambon must be equal.
2. If both rows carry the eight digits and they differ, the rows are two people.
3. Among the rows left, an equal full birth date beats an equal birth year, and an equal birth year beats one that is a year apart. Rows that are more than a year apart are two people (ADR-0020).
4. A row without the digits is matched by the rules above without step 2. Nobody is dropped for lack of an ID, and the digits are never the only way to match.

Against the registry, nobody is matched when more than one person still fits (ADR-0020).

### 2. The same อสม.

1. The ทะเบียน อสม. says who an อสม. is, and in which unit and village. The totals of the three jobs still come from the reports of the 3-doctor system.
2. **A citizen and their อสม.:** the national ID of หมอคนที่ 1 is compared with the ทะเบียน อสม. through a keyed hash that cannot be turned back. Without an ID, the name decides.
3. **A row of NCDs or นับคาร์บ, a screener, an `อสม.รับผิดชอบ`:** the name without prefix and spaces is compared with the ทะเบียน อสม. of the same service unit.
4. **Two of one name in a unit:** the หมู่ที่ of the row decides when the row has one. Otherwise the page says that they cannot be told apart. The system never guesses.

### 3. Where the two systems do not agree

1. **The principle.** This system only reads. It corrects nothing and never says which system is right. Staff make the two agree at the source.
2. **A page of its own.** `ตรวจสอบข้อมูล` is in the menu for all four roles. A unit user sees the items of their own units; the district office sees every unit. It has the two forms of [ADR-0028](0028-two-forms-of-every-report-tab.md): counts per unit and kind with several units on view, and the items with a download with one unit on view. It holds no setting.
3. **What is compared:** area data and the identity of an อสม., and nothing else. The results of the three jobs are in one system only.

   | Kind | An item is |
   | --- | --- |
   | Service unit | A name or a code that the two systems write differently, or that one of them lacks |
   | Village | A tambon and หมู่ที่ that one system lacks |
   | อสม. in one system | An อสม. on the ทะเบียน อสม. and on no report, or the other way round |
   | อสม. who differs | The same national ID with two spellings of the name, or with two service units |
   | Unit of a citizen | The registry names one unit and the village of the person belongs to another; a count per village, never a name |

4. **The words of an item.** It shows the value of the 3-doctor system and the value of thaiphc side by side, and `ข้อมูลสองระบบไม่ตรงกัน โปรดตรวจสอบและแก้ให้ตรงกัน`. An item found in one system reads `พบในระบบเดียว โปรดตรวจสอบทั้งสองระบบ`. It never points to one side, and no word or colour calls a value wrong.
5. **An อสม. in two units.** When the systems name different units for one อสม., staff of both units see the item, with the name and both unit names, because one of them has to correct it. This opens the item only. The work of that อสม. stays with the unit that the report of the 3-doctor system names.
6. **Until they agree,** the figures of the three jobs follow the reports of the 3-doctor system, and areas follow thaiphc, as before. `วิธีอ่านข้อมูล` says so once, and says that this does not mean the value is right. An item does not say it.
7. **Nothing to press.** There is no button for "corrected" or "seen", and staff cannot start a sync. An item leaves by itself after the sync in which the sources agree. The page shows the date and time of the data of each source and the time of the next run.
8. **A daily count** of items per unit and kind is kept, without names.
9. **Fresh registry details for open items.** In each daily run the details of the people named in open items are read again from the 3-doctor system, at most 500 a day, the oldest read first. The cycle of two weeks for everyone stays.
10. **Citizens from the registry** appear as counts only. Lists of registry people stay with the district roles (ADR-0008).

### 4. Every change is measured

An issue that changes a rule of this record reports, before and after: how many are matched, how many are not, and how many change their match. It is measured on Staging and on Production before the release, in totals only.

## Alternatives Considered

- **The eight digits as a key:** hundreds of people share them. Rejected.
- **Ignoring the digits:** a person keeps getting the result of a namesake of the same tambon and birth year. Rejected.
- **The ทะเบียน อสม. as the base of the totals:** the jobs are recorded in the 3-doctor system, and its reports are what the district is measured by. Rejected.
- **The page inside `/admin`:** only a `SUPER_ADMIN` opens it, and the staff of a unit are the ones who correct the source. Rejected.
- **Saying that thaiphc is right, because areas follow it:** the system can see that two values differ and not which one is true. Rejected by the PO.
- **A button that reads the source again:** the files of the 3-doctor system cover the whole district and are fetched with the district's account from Thailand, so the browser of a unit cannot fetch them. Rejected.
- **Three runs a day:** a correction would show the same afternoon. The PO keeps one run a day, because the files are large.

## Consequences

### Positive
- A spelling that differs between the systems is found by the national ID and shown to the people who can correct it.
- One record holds the rules, and every change of them comes with numbers.

### Negative / Trade-offs
- Decision 1 is in force since #220 (`src/shared/person-matching.ts`). Four things follow from it:
  - Two rows of one list are the same person only when nothing that both give differs: digits, birth year, day and month of birth.
  - A registry entry without a birth year takes part by name and tambon. It fits as well as one that is a year apart, so a person can lose a match of that kind. Nobody without a birth year is counted as aged 60 or over.
  - The step that places a screened row by the person's village in the registry asks for a unit and not for a person. When two entries still fit and both live in villages of one unit, the row gets that unit; otherwise it gets none from this step (ADR-0023).
  - Rows stored before #182 have neither the digits nor the birth date and are matched by name, tambon and birth year. A file that no longer has `เลขบัตรประชาชน` is accepted and reported (ADR-0027, decision 7).
- A national ID entered wrongly in the registry now keeps a person unmatched. They stay in every total, without village from the registry and without dependency group.
- Decision 3.5 is the first case in which a unit user reads the name of an อสม. whom one system places in another unit. Its endpoint needs a test that it returns the item and nothing else of that unit.
- The registry needs a blind index for the national ID of หมอคนที่ 1. Existing rows get it inside the Worker, where the ciphertext is already read for the sync.
- A correction at the source shows the next morning. A detail of the registry outside an open item still takes two to three weeks.
- thaiphc is as fresh as its own refresh, which this system cannot speed up (ADR-0030).

### Invariants & Guardrails
- Never match people on the eight digits alone, and never drop a person for lack of them.
- Never assign a row to one of two อสม. of the same name by a guess.
- Never say, in words or colour, which of the two systems is right.
- Never add a field or a button with which staff change or acknowledge an item.
- Never return the name of a citizen of the registry on `ตรวจสอบข้อมูล`. To challenge this record:
  > _Contradicts ADR-0029 (matching and the data check page), but worth reopening because…_
