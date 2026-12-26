# ADR-0024: Work Added in a Period, and Refusal of Shrunken Source Files

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** Overview tab (`ผลงานตามช่วงเวลา`), `GET /api/dashboard/trends`, `POST /api/sync/stage`, `scripts/th-sync-runner.mjs`
- **Supersedes in part:** [ADR-0012](0012-yoy-comparison-and-unit-progress-snapshots.md) (section 2.3, item 2: the series of cumulative shares; section 2.4, item 2: the 3-line chart)
- **Related:** [Issue #164](https://github.com/9GotStory/3doctor-dashboard/issues/164), [Issue #165](https://github.com/9GotStory/3doctor-dashboard/issues/165), [Issue #166](https://github.com/9GotStory/3doctor-dashboard/issues/166)

---

## Context

The trend card drew cumulative shares on a 0 to 100% axis, for days with a snapshot only. Every range looked the same, and a reader could not tell how much was done or which units did not move.

Daily figures also depend on the source. It once sent a file with a small part of its usual rows, and the system used it until the next sync.

## Decision

### 1. Work by period

1. **Measure.** The card shows work added: people screened for the elderly job, and volunteers who have started (`total - not_started`) for NCDs and CARB.
2. **Periods.** 7, 30 and 90 days, and the whole fiscal year. A period stays inside its fiscal year and ends today at the latest.
3. **Baseline.** Work counts from the last recorded day before the period. Without one, it counts from the first recorded day inside it, and the page says so.
4. **A figure belongs to the sync that found it.** It covers everything since the recorded day before. A day without a sync has no column.
5. **Not recorded is not zero.** Days up to the first snapshot are shaded. Counts of `0009` that are `NULL` do not start a job.
6. **Service units.** A unit "without added work" has added nothing and still has people or volunteers left. A finished unit is not counted. Rows without a unit are in the totals of district roles and never in the list.
7. **Tambon filter.** A snapshot counts whole units, so a tambon means the whole units that work in it. The page says so.

### 2. Shrunken source files

1. `POST /api/sync/stage` answers `409 ROWS_DROPPED` when the data in use has at least 100 rows and the new file has fewer than half of them. It compares only the same fiscal year and dataset.
2. Nothing is staged, the data in use stays, and no snapshot is taken from the short file. `sync_meta.last_status` and the audit log (`SYNC_REFUSED`) keep both row counts.
3. The runner treats it as any other failure, so its hourly retries can pick up a complete file.
4. `--accept-fewer-rows` with an explicit `--module` accepts the file, after an operator has checked the source. The Sync Console has no such option.

## Consequences

- The waiting list shrinks every day by nature. Half is far more than a day of work, and far less than what an incomplete file loses.
- A file that lost less than half of its rows still passes.
- When syncs stop for a long time and the list really halves meanwhile, an operator has to accept the first file.
- Days from before the first snapshot cannot be filled in.
- One snapshot holds all jobs. When the file of one job was refused or failed and another job was synced on the same day, that job shows 0 for the day, and its work appears on the day of its next sync.
- Matching rows to a unit again moves their work to that unit, which then shows as added there. The total of the district does not change.
