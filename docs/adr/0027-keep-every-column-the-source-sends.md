# ADR-0027: Keep Every Column the Source Sends

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** Parsers (`src/shared/excel-parser.ts`, `src/shared/personal-parser.ts`), sync routes and repositories (`src/worker/`), `migrations/`, Sync Console, Privacy (PDPA)
- **Supersedes in part:** [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md) (PDPA Data Minimization: the national ID is stripped from the elderly lists and never stored in any form), [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md) ("the elderly lists never store one"), [ADR-0020](0020-elderly-tab-definitions-and-person-level-registry-use.md) (decision 15: the village of a screened person comes from the registry), and [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md) (part 3: the order of steps)
- **Related:** [ADR-0024](0024-work-by-period-and-shrunken-source-files.md), [ADR-0028](0028-two-forms-of-every-report-tab.md), [ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md), [ADR-0030](0030-the-worker-reads-thaiphc.md)

---

## Context

The PO decided on 2026-12-27 that this system keeps everything a source sends: "เก็บทุกข้อมูล ทุกคอลัมน์". A column that looks useless today is kept too. The source can stop sending a file: NCDs and นับคาร์บ of fiscal year 2569 can no longer be fetched, so what was dropped then is lost.

What is kept and dropped today:

- **NCDs, นับคาร์บ and the waiting list** store every header in `record_json`, except `เลขบัตรประชาชน`.
- **The screened list** has a parser of its own. It maps fifteen columns and drops the rest without a word: `ลำดับ`, `บ้านเลขที่`, `หมู่ที่`, `อำเภอ`, `จังหวัด`, and the day and month of birth. The village of a screened person is therefore looked up in the registry, although the file states it.
- **Both elderly lists** carry `เลขบัตรประชาชน` masked by the source: the first 8 digits, and X for the last 5. It is not a key (394 different values among 4,985 people waiting on 2026-12-27). With name and tambon it tells namesakes apart: 17 pairs of name and tambon on the waiting list and 47 on the screened list hold two or more different values.
- **The parser** drops a column with a blank header, all but one of the columns that share a header, a row whose first cell is empty, and the two title lines of the file.
- **The `CHECK` on `elderly_wait_records`** looks for the header `เลขบัตรประชาชน`, not for a number. A national ID under another header would pass it.
- **The registry** is read from a form. Fields that the parser does not know are dropped, and so are the codes of province, district and tambon and the raw codes of the dependency group and อสค.
- **thaiphc** is read by explicit column lists.

## Decision

1. **The rule.** Every column that a source sends is stored. Nobody proposes a shortlist of columns worth keeping.
2. **The screened list stores every header**, as the other three files do. The columns that figures are computed from stay as they are.
3. **The parser keeps every cell that holds a value.** A column with a blank header is named by its position. Columns that share a header are all kept. A row with an empty first cell is kept when another cell holds a value; only a row that is empty throughout is skipped. The two title lines are kept with the sync run.
4. **The source-masked ID is stored as sent**, in both elderly tables. It is read only to match people ([ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md)). No page, download or log holds it.
5. **A full number is never stored there.** If a source ever sends 13 digits, the parser cuts the value to the first 8 digits and X before it leaves the parser, and the Worker checks again. The sync does not stop; its history records the event. The guard looks at values, under whatever header: no cell of these tables holds 13 digits in a row.
6. **House number, หมู่ที่ and birth date of a screened person.** House number and หมู่ที่ are shown in the list of people and in its download. The village of a screened person comes from the file first and from the registry second. The full birth date is stored and read to match people; pages and files keep showing age and birth year.
7. **A change of columns is reported.** The headers of a file are compared with those of the last sync of the same file and year.
   - A new column is stored at once. The `ซิงก์ข้อมูล` page shows a notice that names it, and the audit log gets one entry.
   - A column that is gone and that no page computes from: the file is accepted, with the same notice.
   - A column that is gone and that a page computes from: the file is refused and the data in use stays, until a `SUPER_ADMIN` accepts it. This is the rule of [ADR-0024](0024-work-by-period-and-shrunken-source-files.md) for a file that lost its rows.
8. **A new column reaches a page only after a decision.** It is stored and reported at once, but no page and no download shows it until someone has decided, because it may hold personal data.
9. **Past fiscal years.** Every year that the source still sends is fetched again to fill the new columns. A year that cannot be fetched keeps its rows; the new columns stay empty and the page says `ไม่มีข้อมูล`. No row is deleted.
10. **The unit of a screened row.** The first step that gives a unit wins: the screener (in NCDs, then in the registry), **the village in the file (new)**, the village of the person in the registry, the only unit of the tambon. A row that takes its unit from the screener does not change.
11. **The registry** stores every field of its list and its form. This is an issue of its own, and its first step reads the names of the fields of the real form, never a value. A field that holds a 13-digit national ID is stored as ciphertext only, as the ID of หมอคนที่ 1 is today.
12. **thaiphc.** Every column of the rows that are read is stored: subdistricts, service units, villages and the ทะเบียน อสม. The national ID and the bank account number of an อสม. are stored as ciphertext. How they are read is in [ADR-0030](0030-the-worker-reads-thaiphc.md).

## Measurements

Production, totals only, 2026-12-27, screened rows of fiscal year 2570. The village in the file is not stored yet, so the village of the person in the registry stands in for it.

| Screened rows | Count |
| --- | --- |
| All | 7,634 |
| Unit from the screener equals the unit of the village | 7,344 |
| The two differ | 1 |
| Person not found in the registry | 259 |
| Namesakes in two units, or a village without a unit | 30 |

## Alternatives Considered

- **A shortlist of useful columns:** less personal data at rest, but nobody knows today which column a later page needs, and a file that is no longer sent cannot be read again. Rejected by the PO.
- **Refusing a file that holds a full national ID:** the sync would stop until someone acts, for a fault of the source. Rejected.
- **A hash of the masked ID in place of the digits:** eight digits are shared by many people, so a hash protects nothing more and cannot be compared with the nine digits that the registry shows. Rejected.
- **The village in the file before the screener:** the two give the same unit for all but one of the rows that can be compared. ADR-0023 stands, and the village in the file helps the rows that the screener cannot place.
- **Leaving the bank account number in thaiphc:** it has no use here and can be read from thaiphc at any time. The PO chose the rule without exceptions.

## Consequences

### Positive
- Namesakes can be told apart, and a screened person has a village without the registry.
- A column that the source adds is never lost, and someone is told that it came.

### Negative / Trade-offs
- The database and its backups hold more personal data: house number, full birth date, the masked ID, and for อสม. the phone number and the bank account number. A scoping mistake or a leak exposes more than before.
- The content hash covers every column. A change in a column that no page uses, such as `ลำดับ`, now makes the sync store the whole file again. One thing is stored and not hashed: the date and time of the export, which the source writes into a title line (`ข้อมูล ณ วันที่ …`, to the second in the elderly lists). With it, no file would ever count as unchanged.
- A decimal with 13 decimals or more is stored to 10 decimals. It is no national ID, but the database refuses 13 digits in a row wherever they stand.
- Decisions 4 and 5 are in force since #184 (`migrations/0013_source_masked_national_id.sql`). A number that is cut leaves the same 8 digits, so the content hash also covers how many were cut; otherwise a source that starts to send full numbers would look unchanged and nobody would be told.
- Decision 10 is in force since #187. A row stored before it, or without its source row, keeps its unit until the next changed file or a Forced Re-Resolve (`docs/deployment.md`, section 7.1).
- Decision 7 is in force since #185 (`migrations/0014_source_column_changes.sql`, `src/shared/source-columns.ts`). `POST /api/sync/stage` answers `409 COLUMNS_MISSING`; `acceptMissingColumns`, or `--accept-missing-columns` with one named dataset, accepts the file, and the Sync Console has no such option. The next file is compared with the accepted one, so a column has to be accepted once. Where the columns of the file in use are unknown, it counts as having every computed column. A client that sends no headers is not checked.
- Decision 6 is in force since #186. A `หมู่ที่` in the file counts also when the area data has no village of that number, as on the waiting list. The PO decided on 2026-12-27:
  - The page shows a house number only where the source has one, because the file of 2570 has `-` in every row. The Excel file always has the column, as the source sends it.
  - For a year without source rows the house number reads `ไม่มีข้อมูล`. `หมู่ที่` keeps the number of the registry, and reads `ไม่มีข้อมูล` only for a person whom the registry does not know.
- Decision 11 is in force since #190 (`migrations/0015_registry_source_fields.sql`). `personal_records.source_fields_json` holds the raw codes and every field that no column holds in full. Each person gets it when their details are next fetched.
  - The detail hash covers every stored field but `ses_idName` and `csrf_test_name`, which belong to the session and not to the person (decided by the PO on 2026-12-27). They are stored as they were when the person was last written.
  - A plain column that was sent a national ID holds it cut to 8 digits and 5 X, so that `/personal` still shows the rest of the text to the district roles. The full text is stored as ciphertext. A value that is nothing but 13 digits counts as a national ID with any spaces and dashes, so a telephone number with an extension can be cut too.
  - `inputCid` and `cidDoctor1`, and the cell and the button of the list with the same number, are fields of a national ID. What their columns cannot take, because it is not 13 digits, is stored as ciphertext too.
  - A cell that the source adds to the list is kept by its position. The list hash then changes for each person whose cell has a value, so their details are fetched again.
- A refused file leaves a dataset at its last state until a `SUPER_ADMIN` looks at the `ซิงก์ข้อมูล` page. Nothing outside this system tells them.

### Invariants & Guardrails
- Never store a full 13-digit national ID in a dataset table.
- Never return the source-masked ID of the elderly lists from an endpoint, a download or a log.
- Never drop a column, a cell with a value or a row without recording it.
- Never show a new column on a page or in a download before someone has decided.
- Never delete the rows of a fiscal year that the source no longer sends. To challenge this record:
  > _Contradicts ADR-0027 (keep every column the source sends), but worth reopening because…_
