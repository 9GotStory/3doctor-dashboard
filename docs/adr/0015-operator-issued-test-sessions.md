# ADR-0015: Operator-Issued Test Sessions for Local and Staging

- **Status:** Accepted. The names in a Staging session are no longer masked; [ADR-0019](0019-unit-users-read-names-of-their-own-unit.md) states how to check pages that list them
- **Date:** 2026-12-24
- **Related:** [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md), [ADR-0008](0008-personal-registry-and-four-tier-rbac.md), [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), [Issue #54](https://github.com/9GotStory/3doctor-dashboard/issues/54)

---

## 1. Context

Google login is the only way to get a session. Automated browser checks cannot pass it, so Staging checks stop at `/login` and local checks mock the whole API. Four-tier RBAC, Service-Unit Scoping and PDPA Name Masking are then only checked in a browser when a person signs in.

Two facts limit the solution. Staging is reachable from the public internet and holds imported Dashboard records. Staging and Production run the same Worker code, separated only by configuration.

---

## 2. Decision

1. **A script creates a session; nothing skips authentication.** `scripts/test-session.mjs` writes a session row to D1 through Wrangler and saves the matching cookie in a local browser-state file. The Worker checks it like any other session, including the live `users.active = 1` join, scoping and masking.
2. **The Worker gets no bypass route, flag, header or secret.** Access to create a session on Staging is the Cloudflare account access that already allows writing to that database.
3. **Only `local` and `staging` are accepted.** The script refuses every other environment, and refuses to run if the Staging database ID matches Production.
4. **Staging is limited to `STAFF` and `UNIT_ADMIN`,** whose names are masked by the server. `ADMIN` and `SUPER_ADMIN` on Staging still need a real Google login. All four roles are available locally, on synthetic data.
5. **Test accounts are fixed, one per role, on a reserved `.invalid` domain,** so no Google account can sign in as one. They are active only between `create` and `revoke`, and both actions are written to `audit_log`.
6. **Standing approval covers this script only.** Creating and revoking these accounts and sessions on Staging needs no separate confirmation. Every other remote D1 change still does.

---

## 3. Considered Options

- **A login route enabled by `APP_ENV` or a secret:** convenient for people, but ships a bypass in the Production bundle that one configuration mistake would open. Rejected.
- **Cloudflare Access service token in front of Staging:** protects the site, but does not create an application session or choose a role. Rejected as a replacement; it could be added separately.
- **Reusing a person's session cookie:** needs no code, but shares a real identity and records test actions under that person's name. Rejected.
- **District roles on Staging:** would cover more pages, but expose full names to automated tools and their logs. Rejected while Staging holds imported records.
- **Replacing Staging data with synthetic data:** would allow all roles, but Staging could no longer check real sync results. Rejected for now.

---

## 4. Consequences

- Service-Unit Scoping and masking can be checked in a real browser on Staging without a person signing in.
- The Google login and `/personal`, `/admin` and `/sync` on Staging still need a person.
- A Test Session is a real session. Its one-hour lifetime rolls forward while it is used, so it must be ended with `revoke`, and its browser-state file must be treated as a credential.
- Staging user lists and audit logs will show the test accounts.
- The script must follow changes to the `sessions` or `users` tables and to the session cookie name. A Worker test covers that contract.
