# ADR-0019: Unit Users Read the Names of Their Own Service Unit

- **Status:** Accepted
- **Date:** 2026-12-25
- **Scope:** Report endpoints and their exports (`src/worker/routes/dashboard.ts`, `src/shared/auth.ts`), Privacy (PDPA)
- **Supersedes in part:** [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md) (section 5: masked names for every role below `SUPER_ADMIN`), [ADR-0008](0008-personal-registry-and-four-tier-rbac.md) (section 1: "PDPA masked" for `UNIT_ADMIN` and `STAFF`), and the sentences on masking for unit roles in [ADR-0007](0007-cloudflare-workers-d1-single-worker-migration.md), [ADR-0010](0010-dashboard-unit-analytics-and-executive-overview.md) and [ADR-0011](0011-lazy-elderly-wait-action-plan-and-paid-read-indexes.md)
- **Related:** [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), [ADR-0015](0015-operator-issued-test-sessions.md), [ADR-0017](0017-volunteer-care-counts-on-the-ncds-tab.md), [Issue #99](https://github.com/9GotStory/3doctor-dashboard/issues/99), [Issue #100](https://github.com/9GotStory/3doctor-dashboard/issues/100)

---

## Context

Until now the Worker masked four name columns (`ชื่อ-นามสกุล`, `ชื่อ`, `ผู้คัดกรอง`, `อสม.รับผิดชอบ`) for `UNIT_ADMIN` and `STAFF` on every report endpoint.

The reports exist so that a service unit can follow up with named people through named อสม. With masked names a unit cannot tell whom a row is about, and cannot help carry out the work. A unit administrator already reads the same data in full in the source system, thaiphc.moph, so masking it here protects nothing.

## Decision

The PO decided on 2026-12-25:

1. **Full names inside the scope.** On the report pages (5 บทบาท NCDs, นับคาร์บ, คัดกรองผู้สูงอายุ) a unit user receives the names of people and อสม. unmasked, for the rows of their own service units. District roles are unchanged.
2. **Both unit roles.** The rule covers `UNIT_ADMIN` and `STAFF`. อสม. hold no account in this system, so `STAFF` means service-unit staff only.
3. **Service-Unit Scoping is the protection.** A unit user never receives a row of another unit. A user with no active unit receives nothing. A row with a blank unit, or one still stored under the district office, goes to district roles only.
4. **Exports follow the screen.** A list export or a work sheet holds what the same user sees on the page, so a unit user's file holds the full names of their own unit. Staff take the lists out themselves and hand them to อสม.
5. **One function decides.** `masksReportNames(user)` answers for every report endpoint. It masks for an unknown role, so a role added later gets no names until someone decides that it should.

What does not change:

- No response holds a national ID, and the elderly lists never store one.
  _Amended by [ADR-0027](0027-keep-every-column-the-source-sends.md): the elderly lists store the masked form that the source sends. No response holds it._
- `/personal` and `/api/personal/*` stay district-only.
- `maskPII()` still redacts logs and audit details.
- Analytics and overview exports stay aggregate-only.
- An อสม. is named in a URL only by the opaque `screenerHash` (ADR-0011), because URLs end up in browser history and logs.
- A tab that shows totals only stays that way (ADR-0017, ADR-0018). This record adds no list.
  _Amended by [ADR-0028](0028-two-forms-of-every-report-tab.md): every report tab names people when one service unit is on view._

Issue #85 left open whether `STAFF` may see counts per อสม. and said that name masking does not change. The first point is answered here and in ADR-0017; the second no longer holds.

## Alternatives Considered

- **Names for `UNIT_ADMIN` only:** the staff who do the follow-up would still see masked names. Rejected.
- **Names behind a button, with an audit entry for each view:** adds a step to daily work on data that the unit already reads in the source system. Rejected.
- **Removing `maskName()`:** the function remains the path for any role that must be masked. Kept.

## Consequences

### Positive
- A unit can act on its lists, search them by name, and print work sheets that อสม. can use.

### Negative / Trade-offs
- A scoping mistake now exposes full names, not masked ones. Tests on each endpoint that returns names check that no role receives a name outside its scope.
- An exported file holds personal data. The unit that takes it out is responsible for it.
- A Test Session on Staging ([ADR-0015](0015-operator-issued-test-sessions.md)) can now read the names of the units it is given. ADR-0015 limited these sessions to unit roles because their names were masked. That reason no longer holds, so a check on Staging reports counts and pass or fail only: no screenshot, page snapshot or response body of a page that lists names.

### Invariants & Guardrails
- Never widen `resolveUserAccessScope()` for a unit role.
- Never return a national ID from a report endpoint.
- Never decide masking in a route or in the client. To challenge this record:
  > _Contradicts ADR-0019 (unit users read the names of their own service unit), but worth reopening because…_
