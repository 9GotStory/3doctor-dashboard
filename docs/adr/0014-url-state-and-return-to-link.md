# ADR-0014: Dashboard URL State & Return-to-Link After Login

- **Status:** Accepted
- **Date:** 2026-12-24
- **Related:** [ADR-0002](0002-oauth-pkce-rbac-tambon-scoping-and-pdpa-masking.md), [ADR-0009](0009-admin-portal-area-master-data-and-service-unit-scoping.md), [ADR-0013](0013-personal-analytics-and-elderly-unit-resolution.md), [Issue #45](https://github.com/9GotStory/3doctor-dashboard/issues/45), [Issue #47](https://github.com/9GotStory/3doctor-dashboard/issues/47)

---

## 1. Context

District officers want to send a รพ.สต. a link that opens a specific Dashboard view. Filters on `/` live in component state, so a view cannot be shared or refreshed, and login discards the requested URL. Sessions last one hour, so most recipients must sign in first. `/personal` already keeps its filters in the URL, including free-text search that can hold a name or national ID.

Links that have been sent cannot be corrected later, so what may appear in a URL is a lasting contract.

---

## 2. Decision

1. **A link describes a view and never grants access.** The Worker keeps computing scope with `resolveUserAccessScope()` and stays the only authority. The client removes values outside the recipient's scope and says so with one generic notice, worded the same for "no access" and "does not exist".
2. **`/` keeps only `year`, `tab`, `tambons`, `units` and `compare` in the URL.** Default values are omitted, so a link without `year` follows the default fiscal year on the day it is opened. Choosing a year pins it.
   _Amended 2026-12-25 ([Issue #104](https://github.com/9GotStory/3doctor-dashboard/issues/104)):_ while `tab=elderly` is open, more names say which part of that tab is open. They leave the URL with the tab. An unknown value is ignored; a unit outside the reader's scope gives the notice of decision 1.
   - `section`: `results` or `list`. Absent means ความคืบหน้า.
   - `focus`: the code of the service unit whose card is open. It picks a unit in a chart and filters nothing.
   - `group`: with `section=list`, the group on the list: `waiting`, `screened`, `normal`, `oneOrTwo`, `threeOrMore`, or `all` ([Issue #107](https://github.com/9GotStory/3doctor-dashboard/issues/107)). Absent means the people waiting.
   - `sheets`: with `section=list`, the work sheets in place of a list: `villages` or `volunteers`.
   - `only` ([Issue #105](https://github.com/9GotStory/3doctor-dashboard/issues/105)): on the list of people, filters separated by commas: `riskLastYear`, `aged80`, `homebound`, `noLastYear` (#107). Each one narrows the list further. They have the names of the API filters. Since #107 they apply to every group.
   - `dimension` ([Issue #106](https://github.com/9GotStory/3doctor-dashboard/issues/106)): on the list of people, only those at risk in this one of the nine dimensions, `1` to `9`. It has the name and the numbers of the API filter. It is ignored with the groups `waiting` and `normal`, where nobody can be at risk.
   - `village` (#107): on the list of people, `<tambon>|<village number>`, as the API filter. It counts only together with one service unit, or for a reader who has one unit. A tambon outside the reader's scope gives the notice of decision 1.
   - `screenerHash` ([Issue #175](https://github.com/9GotStory/3doctor-dashboard/issues/175)): on the list of people, only those of this one อสม., by the opaque token of the API ([ADR-0026](0026-overview-of-one-service-unit.md)), never by name. It leaves the URL when the service units change. A malformed value gives the notice of decision 1; one that matches nobody in the reader's scope lists no one.
   - `state` (#105): with `sheets=volunteers`, the อสม. to show: `finished` (#107), `partWay` or `notStarted`. Absent means every อสม.
   _Amended 2026-12-26 ([Issue #113](https://github.com/9GotStory/3doctor-dashboard/issues/113)):_ the URL of `/personal`.
   - `tab`: `vulnerable`, `population` ([Issue #114](https://github.com/9GotStory/3doctor-dashboard/issues/114)), `doctors` ([Issue #115](https://github.com/9GotStory/3doctor-dashboard/issues/115)), `completeness` ([Issue #116](https://github.com/9GotStory/3doctor-dashboard/issues/116)) or `list`. `analytics`, a tab until #116, opens กลุ่มเปราะบาง and must not get another meaning. The page always writes it. Without it the page opens กลุ่มเปราะบาง, or the list when the URL has a filter of the list, because the list was the first tab when those links were made.
   - The filters of the list have the names and values of `GET /api/personal`. The API refuses an unknown value and the page says so. A filter without a control in view is counted beside “ตัวกรองเพิ่มเติม” and named in the sentence above the list ([Issue #117](https://github.com/9GotStory/3doctor-dashboard/issues/117)). The page never drops one, except an unknown `doctorGap`, `detailState` or `activeState`, as before.
   - `measure`: with `tab=vulnerable`, the group in the ranking: `incomplete`, `noOsk` or `aged80Alone`. Absent means homebound or bedridden people.
   - `show=table`: the summary table in place of the chart.
   - `by`: `village` with the chart, `tambon` with the table. Absent means service units.
   - `unit`: with `by=village`, the unit whose villages show, by the value of the `hospcode` filter.
   - With `tab=doctors` (#115): `show=list` shows the อสม. by name in place of the histograms, `volunteerUnit` (a value of the `hospcode` filter) and `load` (`people30`, `households15`, `dependents1` or `dependents2`, as the API) narrow that list, and `volunteerPage` is its page. They have names of their own because `unit` and `page` belong to other tabs. The API refuses an unknown `load` and the page says so. An อสม. opens the list of their people by the opaque `volunteer` key. Their name is never in the URL.
3. **Free text never enters a page URL.** `/personal` search and table search stay in component state, because URLs persist in browser history, are copied into chats and are sent as referrers.
4. **Tab changes and drill-downs push history; filter changes replace it.**
5. **The destination survives login in `sessionStorage`.** It is single use, limited to `/`, `/personal`, `/admin` and `/sync`, always stripped of `search`, and validated on write and on read. Explicit logout clears it. PKCE and OAuth `state` do not change.

---

## 3. Considered Options

- **Return path inside OAuth `state` or `oauth_states`:** works across tabs, but changes a security-critical, single-use flow for a convenience feature. Rejected.
- **Open-ended same-origin return paths:** need no upkeep when routes are added, but widen the open-redirect surface. Rejected in favour of a fixed list.
- **Silently dropping out-of-scope filters:** simpler, but a recipient could take their own unit's figures for those of the unit named in the link. Rejected.
- **Always writing `year`:** gives stable numbers, but bookmarks go stale every 1 October. Rejected.
- **`POST` for `/personal` search:** API requests do not enter browser history, and request logs redact query strings, so the change adds little. Rejected.

---

## 4. Consequences

- Refreshing `/personal` loses the search text.
- The same link can show different figures to people with different scopes, and in different fiscal years when `year` is absent.
- Renaming a parameter or tab value breaks links already shared. Add new names and keep reading the old ones.
- A new protected route must be added to the return-path list, otherwise login returns the user to `/`.
