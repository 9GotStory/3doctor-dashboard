# Deployment & Rollout Runbook — 3Doctor Dashboard v6.x

> **Architecture:** Single Cloudflare Worker with Static Assets + Cloudflare D1 Paid Plan (**19 tables**, `migrations/0001_init.sql` – `0016_volunteer_item_first_done.sql`, [ADR-0007](adr/0007-cloudflare-workers-d1-single-worker-migration.md) – [ADR-0013](adr/0013-personal-analytics-and-elderly-unit-resolution.md))
> **Rollback Baseline:** GAS `@160` (`git tag gas-deployed/v5.7.0`) + `https://3doctor-dashboard.pages.dev`

---

## 1. Security & CI Invariants

- **Quality-Only CI:** `.github/workflows/ci.yml` runs strictly with `permissions: contents: read` and **zero** Cloudflare deploy tokens or remote D1 secrets.
- **Dependency Audit (online, separate from `pnpm verify`):** `.github/workflows/audit.yml` runs `node scripts/audit-dependencies.mjs` on every pull request and every Monday at 08:00 ICT. Exit code `1` (`VULNERABLE`) means a high or critical advisory: upgrade or replace the named package. Exit code `2` (`AUDIT INCOMPLETE`) means the audit did not finish: read the logged cause, and re-run the job if it is a registry error.
- **Protected `main`:** the GitHub ruleset `Protect main` accepts changes only through a pull request, with `Offline Verification Gate` and `Secret Scan (Gitleaks)` passing. No approval is needed, because there is one maintainer. Force pushes and deletion are blocked, and nobody can bypass the rule, administrators included. `Dependency Audit` is not required, so that a registry outage or a new advisory does not block a fix. If one of the two CI jobs is renamed, change the ruleset in the same pull request, or nothing can be merged.
- **Manual Human-Authorized Deployments:** Staging and Production D1 provisioning, remote migrations, secret rotation, and `wrangler deploy` are executed manually from a maintainer workstation.
- **Secrets Hygiene:** Never place `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `LOGIN_PID`, `LOGIN_PASSWORD`, `SYNC_RUNNER_TOKEN`, or `PERSONAL_PII_KEY` in `wrangler.jsonc`, Git, or CI secrets. Use `wrangler secret put --env <env>` (and ignored `.dev.vars` for optional local real-service dev).
- **Interactive Wizard:** Run `bash scripts/rollout-wizard.sh` to step through Phases 0–4 interactively with `[y/N]` confirmation gates before every remote action.

---

## 2. Prerequisites

- **Node.js 26** (`.nvmrc`) and **pnpm 12+** (`packageManager` in [package.json](../package.json))
- **Cloudflare account** (Cloudflare Workers + D1 Paid Plan for 19-table schema & Paid read indexes `0007`) authenticated via `pnpm exec wrangler login`
- **Google Cloud Console** access to the `3doctor` OAuth 2.0 Client (`Authorized redirect URIs` & `Test users`)
- **Gitleaks** installed locally (`gitleaks dir . --redact=100` / `gitleaks git . --redact=100`)

Install dependencies and run the offline gate before touching Cloudflare:

```bash
pnpm install --frozen-lockfile
pnpm verify
gitleaks dir . --redact=100
```

---

## 3. Provisioning Staging & Production D1 Databases

1. Create both D1 databases via Wrangler:

   ```bash
   pnpm exec wrangler d1 create 3doctor-dashboard-db-staging
   pnpm exec wrangler d1 create 3doctor-dashboard-db-production
   ```

2. Copy each returned `database_name` and `database_id` into [wrangler.jsonc](../wrangler.jsonc) under `env.staging.d1_databases[0]` and `env.production.d1_databases[0]`. Keep the top-level local dummy ID (`00000000-0000-0000-0000-000000000000`) untouched.

3. Verify fail-closed preflight checks pass (rejects placeholders, dummy UUIDs, or mismatched `APP_ENV`):

   ```bash
   pnpm preflight:staging
   pnpm preflight:production
   ```

---

## 4. Configuring Worker Secrets

Generate distinct 256-bit `SYNC_RUNNER_TOKEN` and `PERSONAL_PII_KEY` values per environment (`openssl rand -hex 32`) and upload all 6 secrets via Wrangler:

```bash
for key in OAUTH_CLIENT_ID OAUTH_CLIENT_SECRET LOGIN_PID LOGIN_PASSWORD SYNC_RUNNER_TOKEN PERSONAL_PII_KEY; do
  pnpm exec wrangler secret put "$key" --env staging
done

for key in OAUTH_CLIENT_ID OAUTH_CLIENT_SECRET LOGIN_PID LOGIN_PASSWORD SYNC_RUNNER_TOKEN PERSONAL_PII_KEY; do
  pnpm exec wrangler secret put "$key" --env production
done
```

> **Note:** `OAUTH_REDIRECT_URI` is optional — when omitted, the Worker derives `${requestOrigin}/auth/callback` automatically. Set it only if using a custom domain behind a reverse proxy.

---

## 5. Google Cloud Console OAuth (Parallel-Run Coexistence)

In **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID**:

- **Add** the new Worker callback URLs:
  - `https://<staging-worker-domain>/auth/callback`
  - `https://<production-worker-domain>/auth/callback`
- **Keep** the existing legacy callback URL during the 7-day rollback window:
  - `https://3doctor-dashboard.pages.dev/auth/callback`

---

## 6. Remote D1 Migrations, Legacy `2569` Import & Deploy

### Staging

```bash
pnpm verify
pnpm preflight:staging
pnpm exec wrangler d1 migrations apply DB --remote --env staging

# Import USERS, UNITS, and historical 2569 baseline from a local Google Sheets .xlsx export
# (stored OUTSIDE this Git repo, e.g. /tmp/legacy-2569.xlsx — strips เลขบัตรประชาชน automatically)
node scripts/import-legacy-sheets.mjs \
  --workbook /tmp/legacy-2569.xlsx \
  --year 2569 \
  --db 3doctor-dashboard-db-staging \
  --env staging \
  --execute-remote \
  --confirm-remote

pnpm deploy:staging
```

### Before migration `0013` (source-masked national ID)

Migration `0013` rebuilds both elderly tables with a `CHECK` that refuses 13 digits in a row. One row that breaks it stops the migration, and D1 keeps the old tables. Count such rows first (read-only, the answer must be `0` for both), and note the rows per year to compare afterwards:

```bash
pnpm exec wrangler d1 execute DB --remote --env <env> \
  --command "SELECT list, budget_year, COUNT(*) AS row_count, SUM(instr(replace(replace(replace(replace(replace(replace(replace(replace(replace(t, '1', '0'), '2', '0'), '3', '0'), '4', '0'), '5', '0'), '6', '0'), '7', '0'), '8', '0'), '9', '0'), '0000000000000') > 0) AS refused FROM (SELECT 'wait' AS list, budget_year, tambon || '|' || record_json AS t FROM elderly_wait_records UNION ALL SELECT 'ok', budget_year, full_name || '|' || screener || '|' || summary_result || '|' || coalesce(record_json, '') FROM elderly_ok_records) GROUP BY list, budget_year;"
```

Order: the migration, then the Worker, then the Sync Checkout of the Thailand host. The new runner sends `เลขบัตรประชาชน` as the source masks it, which the Worker before `0013` refuses; a rollback of the Worker needs the older Sync Checkout too.

### Migration `0015` (every field of the registry)

Order: the migration, then the Worker. The runner does not change. The migration adds one empty column; the first refresh after it writes each person again, because the detail hash covers more fields. Compare the totals before and after a refresh (read-only):

```bash
pnpm exec wrangler d1 execute DB --remote --env <env> \
  --command "SELECT COUNT(*) AS active, SUM(detail_synced_at IS NOT NULL) AS with_details, SUM(source_fields_json -> '$.form' IS NOT NULL) AS with_source_fields FROM personal_records WHERE is_active = 1;"
```

### Migration `0016` (first day of each item)

Order: the migration, then the Worker. The runner does not change. The first sync after it marks everything that is already done, also when no file has changed. Compare the entries with the items done in the reports, which the snapshot of the same day counts (read-only):

```bash
pnpm exec wrangler d1 execute DB --remote --env <env> \
  --command "SELECT f.module_key, COUNT(*) AS entries, SUM(f.done_at_start) AS at_start, (SELECT SUM(CASE f.module_key WHEN 'NCDS' THEN ncds_done_self_screen + ncds_done_citizen_screen + ncds_done_advice + ncds_done_osk + ncds_done_home_visit + ncds_done_campaign ELSE carb_done_self + carb_done_invite END) FROM unit_progress_snapshots s WHERE s.budget_year = f.budget_year AND s.snapshot_date = date('now', '+7 hours')) AS items_done FROM volunteer_item_first_done f WHERE f.budget_year = '2570' GROUP BY f.budget_year, f.module_key;"
```

On the first day `entries` equals `items_done`, less the items that two อสม. of one name in a unit have both done and those of rows without a name. Later it can also be higher, because an entry stays when a status goes back or a row leaves the file.

### Live Staging Verification Checklist

1. **Health & Thailand Edge PoP (`colo: "BKK"`):**
   ```bash
   curl -fsS https://<staging-worker-domain>/api/health
   # Expected: {"ok":true,"env":"staging","database":"connected","colo":"BKK"}
   ```
2. **OAuth PKCE & Four-Tier RBAC:**
   - Login as `SUPER_ADMIN` → verify `/` (Executive Overview + YoY + work by period + all modules), `/personal` (5 tabs), `/admin` (3 tabs), and `/sync`.
   - Login as `ADMIN` → verify district-wide unmasked `/` and `/personal`; confirm `/admin` and `/sync` return `403` / redirect to `/`.
   - Login as `UNIT_ADMIN` / `STAFF` → verify Service-Unit Scoping (`users.unit_code`), full names inside the assigned units only ([ADR-0019](adr/0019-unit-users-read-names-of-their-own-unit.md)), and `/personal`, `/admin`, `/sync` redirect back to `/`. A Test Session (below) can replace the Google login for these two roles.
3. **SPA security headers (`public/_headers`):** `curl -fsSI https://<staging-worker-domain>/personal` must show `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin` and `Permissions-Policy`. While logged in, confirm that fonts, charts, toasts and Excel export work. One `script-src eval` console report from Zod's feature probe is expected and harmless.
4. **Instant Revocation:** Set `active = 0` for a test user in Staging D1 → next API request must immediately return HTTP `401` and redirect to `/login` (without waiting for the 1-hour session TTL).
5. **PDPA Data Minimization:** Confirm that D1 refuses a full national ID in both elderly tables. The answer must name `elderly_wait_records` and `elderly_ok_records` (`CHECK`, [ADR-0027](adr/0027-keep-every-column-the-source-sends.md)):
   ```bash
   pnpm exec wrangler d1 execute DB --remote --env staging \
     --command "SELECT name FROM sqlite_master WHERE type = 'table' AND instr(sql, 'no_full_national_id') > 0;"
   ```
6. **Live `colo: "BKK"` Manual Sync & TH Sync Runner:**
   - Press `5 บทบาท NCDs` (or `ทุกงาน`) on `/sync` for the current fiscal year (`2570`) → verify `Terminal` shows `colo=BKK` and commits rows; click again to confirm `/api/sync/touch` skip.
   - Run headless runner test from Thailand:
     ```bash
     WORKER_URL=https://<staging-worker-domain> SYNC_RUNNER_TOKEN=<staging-token> \
       node scripts/th-sync-runner.mjs --module ALL
     ```

### Test Sessions on Staging (no Google login)

`scripts/test-session.mjs` ([ADR-0015](adr/0015-operator-issued-test-sessions.md)) creates a real one-hour session for a fixed `@offline.invalid` test account. On Staging it accepts only `STAFF` and `UNIT_ADMIN`; Production is always refused. `SUPER_ADMIN`, `ADMIN` and the login flow itself still need a real Google login.

```bash
# --unit defaults to the first active unit; --url defaults to $WORKER_URL
pnpm test-session create --env staging --role STAFF \
  --url https://3doctor-staging.<account>.workers.dev --unit <code>[,<code>]

playwright-cli open about:blank
playwright-cli state-load <printed-path>
playwright-cli goto https://<staging-worker-domain>/

# Always finish with revoke, then reload: the page must go to /login
pnpm test-session revoke --env staging
```

- Unit users see full names, and Staging holds imported records. Report counts and pass or fail only; take no screenshot, page snapshot or response body of a page that lists names ([ADR-0019](adr/0019-unit-users-read-names-of-their-own-unit.md)).
- The browser-state file (`~/.config/3doctor-test-session/`, mode `0600`) is a credential until `revoke`. Do not print it, and do not run `playwright-cli cookie-list`, which shows the token.
- The session's hour starts again with every request, so it does not end by itself while a page is in use.
- Each `create` ends the earlier session of the same role. `revoke` ends all of them and deactivates the accounts.
- Both actions appear in `/admin` → audit log as `TEST_SESSION_CREATE` and `TEST_SESSION_REVOKE`.

### Production Cutover

Once Staging passes 100%, repeat the exact gated sequence for `production`:

```bash
pnpm verify
pnpm preflight:production
pnpm exec wrangler d1 migrations apply DB --remote --env production
node scripts/import-legacy-sheets.mjs \
  --workbook /tmp/legacy-2569.xlsx \
  --year 2569 \
  --db 3doctor-dashboard-db-production \
  --env production \
  --execute-remote \
  --confirm-remote
pnpm deploy:production
curl -fsS https://<production-worker-domain>/api/health
```

---

## 7. Automated Daily Auto-Sync on Thailand Host (`scripts/th-sync-runner.mjs`)

Because `https://3doctor.hss.moph.go.th` enforces a Thailand-only Geo-IP firewall (`uproxy-3`) and Workers Cron Triggers do not guarantee `colo: "BKK"`, automated daily syncing runs from a Thailand workstation/mini-PC/VPS calling the Production Worker over HTTPS (Cloudflare Anycast routes Thailand traffic to `colo: "BKK"` automatically; MOPH credentials remain strictly inside Cloudflare Worker Secrets).

1. Create a `0600` environment file **outside** the repository. Skip this step if the file already exists:

   ```bash
   mkdir -p ~/.config/3doctor-sync
   cat <<'ENV' > ~/.config/3doctor-sync/prod.env
   WORKER_URL=https://<production-worker-domain>
   SYNC_RUNNER_TOKEN=<production-sync-runner-token>
   ENV
   chmod 600 ~/.config/3doctor-sync/prod.env
   ```

2. Create the **sync checkout**. The timers run only this copy, so branches in a development checkout never reach Production:

   ```bash
   S=~/.local/share/3doctor-sync
   mkdir -p "$S"
   git clone --branch main --single-branch https://github.com/9GotStory/3doctor-dashboard.git "$S/app"
   pnpm -C "$S/app" install --frozen-lockfile --prod
   # The timers use this exact Node.js, whatever the shell's version manager selects later
   ln -sfn "$(readlink -f "$(command -v node)")" "$S/node"
   ```

   Never switch branches or edit files in it.

3. Install the units from [`scripts/systemd/`](../scripts/systemd/) and enable lingering, so that the timers run with nobody logged in:

   ```bash
   mkdir -p ~/.config/systemd/user
   install -m 644 "$S"/app/scripts/systemd/3doctor-* ~/.config/systemd/user/
   systemctl --user daemon-reload
   systemctl --user enable --now 3doctor-sync.timer 3doctor-personal-sync.timer
   loginctl enable-linger   # applies to all of this user's units, not only these
   ```

| Timer | Schedule | Runs | If it fails |
| --- | --- | --- | --- |
| `3doctor-sync.timer` | Daily `08:00 ICT`, up to 10 minutes later | `--module ALL` | 4 attempts, one hour apart |
| `3doctor-personal-sync.timer` | Sunday `03:00 ICT`, up to 15 minutes later | `--module PERSONAL --detail-limit 17000 --refresh-older-than-days 13` | 3 attempts, one hour apart |

- One hour after the last failed attempt, `3doctor-sync-alert@.service` shows one desktop notification. If nobody is logged in, it tries every 5 minutes until the notification can be shown. It contains only the unit name.
- A retry is safe: the 4-module sync skips modules that are already up to date, and the Personal Registry refresh continues with the details that are still due.
- The weekly run fetches details of new and changed people first, then the oldest details. Each attempt stops after 17,000 requests (about one hour), so everyone is refreshed every two weeks. Raise `--detail-limit` before the registry reaches 34,000 people.
- The weekly run counts as failed when a whole request fails, or when nobody could be fetched in 10 batches in a row. Single registry details that could not be fetched are only counted in the log (`failed=`), and the next run tries them first.
- After the details, the weekly run keeps that day's totals per service unit ([ADR-0022](adr/0022-weekly-registry-snapshots.md)). The log and the audit log (`/admin`) say `PERSONAL_SNAPSHOT` and whether they were saved. `Not saved` means that the refresh did not reach everybody, for example because more than 1% of the people still wait for details. `Failed` means that writing the totals failed. In both cases what was fetched stays, and the run does not count as failed, so no notification appears. Start `3doctor-personal-sync.service` again to keep that week, best on the same day.
- The units need systemd 254 or later (`RestartMode=direct`).
- A run missed while the host was off or asleep starts when the host is back.

**Update the sync checkout** after each Production deploy:

```bash
S=~/.local/share/3doctor-sync
git -C "$S/app" pull --ff-only
pnpm -C "$S/app" install --frozen-lockfile --prod
install -m 644 "$S"/app/scripts/systemd/3doctor-* ~/.config/systemd/user/
systemctl --user daemon-reload
```

If `.nvmrc` changed, or the linked Node.js version was removed, run the `ln -sfn` line from step 2 again.

**Check, run or pause the syncs.** For the weekly refresh, use `3doctor-personal-sync` instead of `3doctor-sync`:

```bash
systemctl --user list-timers '3doctor*'
journalctl --user -u 3doctor-sync.service -n 50 --no-pager

# Run now. reset-failed is needed once the retries are used up
systemctl --user reset-failed 3doctor-sync.service
systemctl --user start --no-block 3doctor-sync.service

# Pause, also across a reboot. The second line cancels a pending retry
systemctl --user disable --now 3doctor-sync.timer
systemctl --user stop 3doctor-sync.service

# Resume. A run missed during the pause may start immediately
systemctl --user enable --now 3doctor-sync.timer
```

**When fetching a file fails** (`fetch-raw HTTP 502`), Workers Logs of the Worker hold one line for every login to the 3-doctor system and every call that fetches a file, kept for 7 days. Filter by `event = upstream`:

- `step` (`login-page`, `login`, `csrf`, `export`, `download`) and `attempt` tell which call failed, `status` or `error` how, and `ms` after how long, up to the start of the answer. A file that stops halfway therefore shows as `status` 200. After an expired session everything runs again, and `attempt` starts again at 1. `cfRay` and `cacheStatus` are there when the answer had them.
- `status` 522 after about 19,000 ms means that the source did not accept the connection. It drops connections from outside Thailand without an answer, so the likely cause is the way out of Cloudflare, not the source ([#233](https://github.com/9GotStory/3doctor-dashboard/issues/233)).
- The lines never hold a URL, file name, cookie or content. Keep it so.
- `download` with `error` `TimeoutError` after about 10,000 ms means that the Worker gave up an attempt without an answer. It tried again if a line with the next `attempt` follows. A download that works begins to answer in under 100 ms.
- An attempt that is given up has no `status` or `cfRay`. A 522 usually takes 19 s, so it shows only on an attempt that is not given up and has that much time left. After a slow export there may be none, and the fault then shows as `TimeoutError` only.
- One `fetch-raw` request ends within 55 s, before the runner stops waiting at 60 s. A download gets up to 3 attempts in that time, fewer when the export was slow; each new one asks at another URL. If the last one runs out of time after a 522, the message still shows the 522.

The runner automatically computes the current Thai fiscal year (`Asia/Bangkok`, UTC+7) and rolls over on **October 1 00:00:00 ICT** (`2569` → `2570` → `2571`, ...).

### 7.1 จับคู่หน่วยบริการใหม่ (Forced Re-Resolve)

`ELDERLY_OK` service units are resolved while rows are ingested, so the Content-Hash Skip keeps the old mapping when only the unit data, the registry or the order of the steps has changed. The order is in [ADMIN_GUIDE §2.3](ADMIN_GUIDE.md#23-ผลคัดกรองผู้สูงอายุอยู่ในหน่วยบริการใด). Since #187 the village in the file comes before the village of the registry; since #220 the digits of the national ID and the birth date also tell who the person in the registry is. Rows stored earlier take the new rules only from this procedure or from the next changed file. `--force` skips `/api/sync/touch` and ingests the unchanged dataset again.

1. Look at `/admin` → `หน่วยบริการ` for units without `hospcode9`. The step that finds a screener in the registry joins through it. Correct a missing code in thaiphc and import the areas again; do not edit it here. The script does not check this.
2. Note the current `ยังไม่ระบุหน่วยบริการ` count for the year. To count the rows whose unit changes, save the unit of each row too, because the old run is deleted afterwards. The query returns no names:

   ```bash
   # <env> is staging or production, 2570 the year. Run it again after step 3 with /tmp/units-after.json
   pnpm exec wrangler d1 execute DB --env <env> --remote --json --command \
     "SELECT r.row_index, r.unit_code, m.content_hash FROM elderly_ok_records r JOIN sync_meta m ON m.active_run_id = r.sync_run_id WHERE m.module_key = 'ELDERLY_OK' AND m.budget_year = '2570' ORDER BY r.row_index" > /tmp/units-before.json
   ```

   Compare `results`, not the whole files, which also hold run metadata. Rows can be compared one by one only while `content_hash` is the same; otherwise the source file changed as well, and only the totals compare. A changed unit can also come from NCDs or the registry, if they changed since the rows were stored.
3. Run on Staging, check the result, then run on Production, one fiscal year at a time:

   ```bash
   # The environment file selects the target. Create a Staging file the same way as prod.env above
   set -a; source ~/.config/3doctor-sync/<staging-or-prod>.env; set +a

   # Optional: fetch and parse only, with no D1 writes to the dataset
   node scripts/th-sync-runner.mjs --module ELDERLY_OK --year 2569 --force --dry-run

   node scripts/th-sync-runner.mjs --module ELDERLY_OK --year 2569 --force
   node scripts/th-sync-runner.mjs --module ELDERLY_OK --year 2570 --force
   ```

4. Compare the count again.

- Always pass `--year`: auto-detection selects only the current fiscal year.
- Do not re-resolve years before 2569: the registry reflects current affiliation and could assign the wrong unit to older data.
- The last-updated time and that day's progress snapshot change even though the source data did not. The audit log does not mark the run as forced.
- Run it also after an area import that changed something ([§7.2](#72-นำเข้าหน่วยบริการและหมู่บ้านจาก-thaiphc)).
- Never add `--force` to the systemd units above.
- `--force` accepts only `NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK` or `ELDERLY`. To fetch registry details again, use `--force-refresh` with `--module PERSONAL_DETAIL`.

### 7.2 นำเข้าหน่วยบริการและหมู่บ้านจาก thaiphc

Service units, villages and the unit of each village belong to thaiphc ([ADR-0023](adr/0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)). Correct them there first, then import. The import always follows thaiphc, also over a stored value. Applying it to Staging or Production needs the PO's confirmation each time, with the dry run shown first.

1. Dry run. It reads both databases, writes nothing to them, and lists every subdistrict, unit and village value that would change. The list is also at the top of the file:

   ```bash
   node scripts/seed-song-areas-from-thaiphc.mjs --env staging --remote --out /tmp/areas-staging.sql
   ```

2. Read the list. Stop if it switches off a unit, removes a village or takes the unit from one, and nobody expected it: accounts of that unit then see less or nothing.
3. Before the first import to Production, check that nobody edited a unit or a village by hand: no `ADMIN_UNIT_CREATE`, `ADMIN_UNIT_UPDATE`, `ADMIN_VILLAGE_UPDATE` or `ADMIN_VILLAGE_BULK_ASSIGN` in the audit log.
4. Run the same command with the same `--out` and `--apply`, away from the daily sync. It compares again and refuses when the result is not the approved file. The unit of the waiting list and the tambons stored on accounts are refreshed in the same step, also when the list was empty; the dry run does not count them.
5. If the list was not empty, run a Forced Re-Resolve ([§7.1](#71-จับคู่หน่วยบริการใหม่-forced-re-resolve)): `NCDS` and `CARB` for every kept year when a unit is new, renamed, switched on or switched off, because their rows name the unit; and `ELDERLY_OK` for any change, with the limit on years of §7.1.
6. Do the same for Production with `--env production`.

The script stops without a change when thaiphc returns an empty list.

---

## 8. Emergency Admin CLI Operations (Fallback to `/admin` Portal)

Accounts are managed and the audit log is read in the live `SUPER_ADMIN` **`/admin`** Portal ([ADR-0009](adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md)). Service units and villages follow thaiphc ([§7.2](#72-นำเข้าหน่วยบริการและหมู่บ้านจาก-thaiphc)); do not change them with SQL. Retain these Wrangler CLI commands for initial bootstrap or emergency recovery:

```bash
# List active users
pnpm exec wrangler d1 execute DB --remote --env production \
  --command "SELECT email, role, tambon, active, notes FROM users ORDER BY role, email;"

# Add or update a user (email must be normalized lowercase; Gmail +tag/googlemail normalized)
pnpm exec wrangler d1 execute DB --remote --env production \
  --command "INSERT INTO users (email, tambon, role, active, notes) VALUES ('staff@example.com', 'บ้านกลาง,บ้านหนุน', 'STAFF', 1, 'รพ.สต.บ้านกลาง') ON CONFLICT(email) DO UPDATE SET tambon=excluded.tambon, role=excluded.role, active=excluded.active, notes=excluded.notes;"

# Immediately revoke a user (takes effect on their very next API request)
pnpm exec wrangler d1 execute DB --remote --env production \
  --command "UPDATE users SET active = 0 WHERE email = 'staff@example.com';"

# View latest audit trail entries
pnpm exec wrangler d1 execute DB --remote --env production \
  --command "SELECT timestamp_ict, email, scope, action, details FROM audit_log ORDER BY id DESC LIMIT 30;"
```

---

## 9. Rollback Procedure (7-Day Parallel-Run Window)

During the first 7 days after Production cutover, legacy GAS `@160` (`git tag gas-deployed/v5.7.0`) and `https://3doctor-dashboard.pages.dev` remain untouched in read-only mode:

1. Direct staff back to `https://3doctor-dashboard.pages.dev` (whose OAuth Redirect URI stays active in Google Cloud Console).
2. Pause both syncs on the Thailand host ([§7](#7-automated-daily-auto-sync-on-thailand-host-scriptsth-sync-runnermjs)) while diagnosing any Worker/D1 issue.
3. Inspect Cloudflare Workers Observability logs and D1 `sync_runs` (`SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT 20;`).
4. Note: `sync_run_id` atomic staging guarantees that any mid-sync failure leaves previously committed D1 data 100% intact.

---

## 10. Backup & Restore (D1)

| What happened | Use | Reaches back |
| --- | --- | --- |
| Wrong `UPDATE` or `DELETE`, bad migration, corrupted data | [Time Travel](#101-restore-with-time-travel) | 30 days (Workers Paid) |
| Database or Cloudflare account lost, or the damage is older than 30 days | [Encrypted export](#103-restore-from-an-export) | 12 months |

A new sync brings back the current 3doctor data. It does **not** bring back `unit_progress_snapshots` (the daily figures), `personal_unit_snapshots` (the weekly registry totals), `volunteer_item_first_done` (the first day each item was seen done), `audit_log`, `users` or `units`. Only these two backups do.

A restore changes live data. Get the maintainer's approval first.

### 10.1 Restore with Time Travel

[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) is always on and costs nothing. A restore **overwrites the whole database in place**: every change after the chosen time is lost, and running queries are cancelled.

1. Pause both sync timers on the Thailand host ([§7](#7-automated-daily-auto-sync-on-thailand-host-scriptsth-sync-runnermjs)).
2. Choose a time just before the damage, with its time zone. Check that it can be used, and write down the current bookmark:

   ```bash
   T="2026-12-24T09:30:00+07:00"   # Gregorian year. On a Thai locale, plain `date` prints 2569
   pnpm exec wrangler d1 time-travel info DB --env production --timestamp "$T"
   pnpm exec wrangler d1 time-travel info DB --env production   # current bookmark, for undo
   ```

   A time before the database was created (2026-12-21) gives an `internal error`.

3. Restore. The output ends with the bookmark that undoes it:

   ```bash
   pnpm exec wrangler d1 time-travel restore DB --env production --timestamp "$T"
   ```

4. Check `/`, `/personal` and `/sync`. If a migration ran after the chosen time, also deploy the Worker version from before it.
5. Check `/admin` → `ผู้ใช้งาน`: accounts that were closed after the chosen time are active again.
6. Resume the sync timers.

To undo, restore to the bookmark from step 3: `pnpm exec wrangler d1 time-travel restore DB --env production --bookmark <bookmark>`.

### 10.2 Monthly encrypted export

The export holds names, addresses and health data in plain text. It must be encrypted **before** it reaches a disk.

- **When:** once a month, in the evening after office hours. The export blocks other database requests, so keep away from the syncs (daily `08:00`, Sunday `03:00`–`07:00`).
- **Where:** `~/3doctor-backups` on the maintainer's workstation, outside every repository and cloud-synced folder, plus one offline copy.
- **How long:** the last 12 monthly files.
- **Passphrase:** the maintainer holds it. Without it the backup cannot be opened.
- **`PERSONAL_PII_KEY`:** national IDs inside the backup stay encrypted with this Worker Secret and cannot be read without it. Cloudflare never shows a secret again, so keep a copy, separate from the backups. Without it, clear `personal_records` and sync the registry again.

Needs `age` and `zstd` (`sudo dnf install age zstd`). Run from the repository, as one block. It asks for the passphrase twice:

```bash
(
  set -euo pipefail
  umask 077
  export LC_ALL=C                          # Gregorian year in the file name
  OUT=~/3doctor-backups/3doctor-$(date +%F).sql.zst.age
  RAM=$(mktemp -d -p "$XDG_RUNTIME_DIR")   # in memory, readable only by you
  trap 'rm -rf "$RAM"' EXIT
  mkdir -p ~/3doctor-backups

  # Wrangler prints and logs a link to the unencrypted file that works for an hour.
  # Keep it off the screen and out of ~/.config/.wrangler/logs.
  WRANGLER_LOG_PATH="$RAM" pnpm exec wrangler d1 export DB --remote --env production -y \
    --output "$RAM/export.sql" > /dev/null

  zstd -q -c "$RAM/export.sql" | age -p -o "$OUT.part"
  mv "$OUT.part" "$OUT"
  ls -l "$OUT"
)
```

Then copy the file to the offline disk. List the files that are past the 12 months, check them, and delete them by hand in both places:

```bash
ls -1 ~/3doctor-backups/3doctor-*.age | head -n -12
```

### 10.3 Restore from an export

Restore into a **new, empty** database. The export creates its own tables, so it fails on a database that already has them.

1. Decrypt into memory:

   ```bash
   RAM=$(mktemp -d -p "$XDG_RUNTIME_DIR")
   age -d ~/3doctor-backups/3doctor-<date>.sql.zst.age | zstd -q -d -o "$RAM/export.sql"
   ```

2. Create the database, put the new `database_id` under `env.production` in `wrangler.jsonc`, and import. Do not apply the migrations: the export contains the tables and the migration history.

   ```bash
   pnpm exec wrangler d1 create 3doctor-dashboard-db-production-<date>
   pnpm exec wrangler d1 execute DB --remote --env production --file "$RAM/export.sql"
   ```

3. Compare the row counts of every table. No output means that they match:

   ```bash
   WRANGLER_LOG_PATH="$RAM" pnpm exec wrangler d1 export DB --remote --env production -y \
     --output "$RAM/restored.sql" > /dev/null
   rows() { grep -oE '^INSERT INTO "[a-z0-9_]+"' "$1" | sort | uniq -c; }
   diff <(rows "$RAM/export.sql") <(rows "$RAM/restored.sql")
   ```

4. End the old sign-ins, and delete the unencrypted files:

   ```bash
   pnpm exec wrangler d1 execute DB --remote --env production \
     --command "DELETE FROM sessions; DELETE FROM oauth_states; DELETE FROM moph_upstream_session;"
   rm -rf "$RAM"
   ```

5. On a new account, set the Worker secrets again ([§4](#4-configuring-worker-secrets)) with the **original** `PERSONAL_PII_KEY`. Then run `pnpm deploy:production`, check `/admin` → `ผู้ใช้งาน`, and run both syncs.

### 10.4 Restore rehearsal

Rehearse once a year, and after a migration that changes many tables. This restores into a throwaway local database in memory, never into Staging or Production. Run it from the repository, as one block:

```bash
(
  set -euo pipefail
  umask 077
  RAM=$(mktemp -d -p "$XDG_RUNTIME_DIR")
  trap 'rm -rf "$RAM"' EXIT
  export WRANGLER_LOG_PATH="$RAM"
  age -d ~/3doctor-backups/3doctor-<date>.sql.zst.age | zstd -q -d -o "$RAM/export.sql"

  echo '{ "name": "drill", "d1_databases": [{ "binding": "DRILL", "database_name": "drill", "database_id": "00000000-0000-0000-0000-000000000000" }] }' > "$RAM/wrangler.jsonc"
  pnpm exec wrangler --cwd "$RAM" d1 execute DRILL --local -y --file "$RAM/export.sql" > /dev/null
  pnpm exec wrangler --cwd "$RAM" d1 export DRILL --local --output "$RAM/restored.sql" > /dev/null

  rows() { grep -oE '^INSERT INTO "[a-z0-9_]+"' "$1" | sort | uniq -c; }
  rows "$RAM/restored.sql"
  diff <(rows "$RAM/export.sql") <(rows "$RAM/restored.sql") && echo "Row counts match in every table"
)
```

| Date | Data | Result |
| --- | --- | --- |
| 2026-12-24 | Synthetic, 32,803 rows, 42 MB of SQL | Row counts and contents match in every table. The import took 2 to 5 minutes |

