# ADR-0030: The Worker Reads thaiphc, Read-Only and Every Day

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `wrangler.jsonc`, sync routes (`src/worker/routes/sync.ts`), TH Sync Runner, `scripts/seed-song-areas-from-thaiphc.mjs`, `scripts/verify-governance.mjs`, Sync Console, Deployment
- **Supersedes in part:** [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md) (areas are imported by an operator's script on demand) and [ADR-0023](0023-source-data-is-read-only-and-unit-scope-of-screening-results.md) (part 1: `--apply` runs only the SQL file of a dry run; stored rows keep their unit until an operator's Forced Re-Resolve)
- **Related:** [ADR-0024](0024-work-by-period-and-shrunken-source-files.md), [ADR-0027](0027-keep-every-column-the-source-sends.md), [ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md)

---

## Context

Areas come from thaiphc through a script that an operator runs from a workstation: a dry run first, then `--apply`. Nothing runs it on a schedule, so a correction in thaiphc reaches this system when someone remembers.

[ADR-0029](0029-matching-of-people-and-volunteers-and-the-data-check-page.md) adds the ทะเบียน อสม. from thaiphc and a page where staff see what the two source systems disagree on. After a correction at the source, an item must leave the page without anyone asking for an import. The PO therefore wants the read to be automatic.

Facts of 2026-12-27:

- The database of thaiphc is in the same Cloudflare account, as `thaiphc-portal-db-prod` and `thaiphc-d1-portal-db-staging`. The Staging one holds the district too: 1,571 อสม., 85 villages, 18 service units.
- thaiphc itself last took in the อสม. of the district on 2026-12-14 (Production) and 2026-11-26 (Staging).
- A second copy of the rules of the import once drifted from the sync (#79, ADR-0023).

## Decision

1. **A second database binding.** The Worker reads thaiphc through a D1 binding of its own. Production reads `thaiphc-portal-db-prod`; Staging reads `thaiphc-d1-portal-db-staging`.
2. **Read-only.** The Worker never writes to that binding. One module holds every statement sent to it, and a test proves that each of them is a `SELECT`.
3. **Once a day.** The TH Sync Runner starts the read in the 08:00 run, before the files of the 3-doctor system, so that the units of that day's rows follow that day's areas. The PO keeps one run a day.
4. **One set of rules, in the Worker.** `scripts/seed-song-areas-from-thaiphc.mjs` stays as a command for an operator. It calls the same rules and keeps its dry run.
5. **Applied without asking:** an อสม. who is new, has left, moved to another village, or changed a name or any other field; the name of a service unit or a village.
6. **Held until a `SUPER_ADMIN` accepts it** on the `ซิงก์ข้อมูล` page, because these change which unit reads which row: a service unit switched off, a village removed, a village that changes or loses its service unit, and a ทะเบียน อสม. that lost more than half of its rows. The page shows a notice with the changes. The data in use stays meanwhile.
7. **After an accepted change, the next sync finds the unit of the stored rows again**, for every dataset of the years that the source still sends. A year that can no longer be fetched keeps its units, and the `ซิงก์ข้อมูล` page says so. The unit of a row is a value that this system works out; no source sends it, so working it out again changes no source data.
8. **Freshness is shown.** Pages show the date of the data of thaiphc next to that of the 3-doctor system. The `ซิงก์ข้อมูล` page warns when the data of thaiphc is older than 7 days. How often thaiphc takes in its own data is a matter of that system.
9. **What is stored** follows [ADR-0027](0027-keep-every-column-the-source-sends.md), decision 12.

## Alternatives Considered

- **A read-only endpoint in thaiphc:** the Worker could not write even by mistake. It needs work in the other system and one more secret. Reopen this if the binding is ever used to write.
- **Cloudflare credentials on the sync host, to run the script there:** that host holds only the token of the sync today. Rejected.
- **Keeping the import by hand:** an item on `ตรวจสอบข้อมูล` would stay for days after staff corrected the source. Rejected by the PO.
- **Applying every change without a hold:** a village that loses its อสม. in thaiphc loses its unit, and its people waiting vanish from the pages of that unit before anyone has looked. Rejected.
- **Staging reads the Production database of thaiphc,** as the script does today: fresher data, but a fault on Staging could then touch Production data of another system. Rejected.

## Consequences

### Positive
- A correction in thaiphc reaches this system the morning after thaiphc has it, with nobody running an import.
- The rules of the import exist once.

### Negative / Trade-offs
- A D1 binding can write. Only the code and its test keep this one read-only.
- `wrangler.jsonc`, the checks of `scripts/verify-governance.mjs` on it, `AGENTS.md` and `docs/deployment.md` change in the issue that builds this. A deploy now needs the database of the other system to exist.
- Staging reads older data of thaiphc than Production, so the two can show different items on `ตรวจสอบข้อมูล`.
- A held change waits until a `SUPER_ADMIN` opens the `ซิงก์ข้อมูล` page. Nothing outside this system tells them.
- The read is only as fresh as thaiphc. On 2026-12-27 that was 13 days.

### Invariants & Guardrails
- Never send a statement other than `SELECT` to the binding of thaiphc.
- Never bind Staging or a local Worker to the Production database of thaiphc.
- Never apply a held change without a `SUPER_ADMIN`.
- Never keep a second copy of the rules of the import outside the Worker. To challenge this record:
  > _Contradicts ADR-0030 (the Worker reads thaiphc), but worth reopening because…_
