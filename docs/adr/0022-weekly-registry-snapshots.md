# ADR-0022: Weekly Registry Snapshots per Service Unit

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** Database (`migrations/0010_registry_snapshots.sql`), Sync (`src/worker/routes/sync.ts`, `scripts/th-sync-runner.mjs`), Personal Registry API
- **Related:** [ADR-0008](0008-personal-registry-and-four-tier-rbac.md), [ADR-0012](0012-yoy-comparison-and-unit-progress-snapshots.md), [ADR-0021](0021-registry-analytics-definitions.md), [Issue #118](https://github.com/9GotStory/3doctor-dashboard/issues/118)

---

## Context

`personal_records` holds only the present state. The PO wants to see later whether more homebound and bedridden people get three doctors, and whether the registry becomes more complete. A week that is not recorded cannot be filled in afterwards, so recording starts before there is a design that shows it.

## Decision

1. **One table, `personal_unit_snapshots`,** keyed by day (`Asia/Bangkok`) and service unit, with 14 head counts. No name, national ID, address, phone number or personal key. It is separate from `unit_progress_snapshots`, which has a fiscal year in its key and is written daily. This makes 18 tables.
2. **Definitions.** Those of ADR-0021. People, homes and units are read by the same code as the page, and a test compares the totals with it: only active people with details fetched count, and the unit comes from the village first. People without a unit are in the row with `unit_code = ''`, so the rows of a day add up to the district. Each working unit has a row, also with nobody in it.
3. **When.** The runner asks once, with `POST /api/sync/personal/snapshot`, after `--module PERSONAL` has scanned the whole list and has gone through the details. The Worker checks for itself that every active person has been seen since the scan began, and that at most 1% of them wait for details (`MAX_WAITING_SHARE`). Otherwise it writes nothing and says so (`saved: false`). The share is our own choice: a few people fail for their own reasons each week, and more than that would show as a drop in every count.
   - A run that stops at `--detail-limit` can be complete. New and changed people come first, and the limit only spreads the renewal of older details over two weeks.
   - Another list scan during the refresh, for example from `/sync`, does no harm.
   - A list or detail run alone, or a list with `--list-limit`, asks for no snapshot.
4. **Day.** The day on which the scan began, so a refresh that ends after midnight, or a repeated request, stays one snapshot. A second refresh on that day replaces the first: the rows of the day are deleted and written again in one transaction. A failure leaves the earlier rows of that day.
5. **Errors.** The refresh is committed before the snapshot. A snapshot that failed or was not saved is in the log of the runner and in the audit log (`PERSONAL_SNAPSHOT`), and the weekly job still succeeds, so there is no desktop notification.
6. **Reading.** `GET /api/personal/snapshots`, for `ADMIN` and `SUPER_ADMIN`, gives the latest 53 snapshots, oldest first. Units have their present names. No page uses it yet: how a trend looks is designed once several weeks exist. Rows are never deleted.

## Alternatives Considered

- **The Worker takes the snapshot by itself after the last detail batch:** needs no change on the sync host. But the Worker cannot tell a run that ended at its limit from one that broke off, so about every second week would be missing. Rejected.
- **Daily, with the other snapshot:** the registry changes once a week, so six of seven rows would repeat. Rejected.
- **A copy of the registry each week:** could answer any later question, but multiplies personal data. Rejected.

## Consequences

- Recording starts with the first complete refresh after the migration, the Worker **and** the runner on the sync host are updated. An older runner never asks, and a newer runner against an older Worker logs an error and goes on.
- About 20 rows a week. Taking one reads the registry like opening one tab of `/personal`.
- Ages count from the calendar year, so the counts of people aged 60 and 80 and over jump at the first refresh of January.
- A village given to another unit moves its people from then on. Earlier rows keep the old unit.
- A sync cannot bring these rows back. Only the backups do.
