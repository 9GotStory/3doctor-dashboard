# Deployment & Rollout Runbook — 3Doctor Dashboard v6.x

> **Architecture:** Single Cloudflare Worker with Static Assets + Cloudflare D1 Paid Plan (**17 tables**, `migrations/0001_init.sql` – `0008_unit_progress_snapshots.sql`, [ADR-0007](adr/0007-cloudflare-workers-d1-single-worker-migration.md) – [ADR-0013](adr/0013-personal-analytics-and-elderly-unit-resolution.md))
> **Rollback Baseline:** GAS `@160` (`git tag gas-deployed/v5.7.0`) + `https://3doctor-dashboard.pages.dev`

---

## 1. Security & CI Invariants

- **Quality-Only CI:** `.github/workflows/ci.yml` runs strictly with `permissions: contents: read` and **zero** Cloudflare deploy tokens or remote D1 secrets.
- **Manual Human-Authorized Deployments:** Staging and Production D1 provisioning, remote migrations, secret rotation, and `wrangler deploy` are executed manually from a maintainer workstation.
- **Secrets Hygiene:** Never place `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `LOGIN_PID`, `LOGIN_PASSWORD`, `SYNC_RUNNER_TOKEN`, or `PERSONAL_PII_KEY` in `wrangler.jsonc`, Git, or CI secrets. Use `wrangler secret put --env <env>` (and ignored `.dev.vars` for optional local real-service dev).
- **Interactive Wizard:** Run `bash scripts/rollout-wizard.sh` to step through Phases 0–4 interactively with `[y/N]` confirmation gates before every remote action.

---

## 2. Prerequisites

- **Node.js 26** (`.nvmrc`) and **pnpm 12+** (`packageManager` in [package.json](../package.json))
- **Cloudflare account** (Cloudflare Workers + D1 Paid Plan for 17-table schema & Paid read indexes `0007`) authenticated via `pnpm exec wrangler login`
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

### Live Staging Verification Checklist

1. **Health & Thailand Edge PoP (`colo: "BKK"`):**
   ```bash
   curl -fsS https://<staging-worker-domain>/api/health
   # Expected: {"ok":true,"env":"staging","database":"connected","colo":"BKK"}
   ```
2. **OAuth PKCE & Four-Tier RBAC:**
   - Login as `SUPER_ADMIN` → verify `/` (Executive Overview + YoY + Trends + all modules), `/personal` (2 tabs), `/admin` (4 tabs), and `/sync`.
   - Login as `ADMIN` → verify district-wide unmasked `/` and `/personal`; confirm `/admin` and `/sync` return `403` / redirect to `/`.
   - Login as `UNIT_ADMIN` / `STAFF` → verify Service-Unit Scoping (`users.unit_code`), `PDPA` header badge, server-masked names (`maskName`), and `/personal`, `/admin`, `/sync` redirect back to `/`. A Test Session (below) can replace the Google login for these two roles.
3. **SPA security headers (`public/_headers`):** `curl -fsSI https://<staging-worker-domain>/personal` must show `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin` and `Permissions-Policy`. While logged in, confirm that fonts, charts, toasts and Excel export work. One `script-src eval` console report from Zod's feature probe is expected and harmless.
4. **Instant Revocation:** Set `active = 0` for a test user in Staging D1 → next API request must immediately return HTTP `401` and redirect to `/login` (without waiting for the 1-hour session TTL).
5. **PDPA Data Minimization:** Confirm zero raw `เลขบัตรประชาชน` exist in D1:
   ```bash
   pnpm exec wrangler d1 execute DB --remote --env staging \
     --command "SELECT COUNT(*) AS forbidden_count FROM elderly_wait_records WHERE instr(record_json, 'เลขบัตรประชาชน') > 0;"
   ```
6. **Live `colo: "BKK"` Manual Sync & TH Sync Runner:**
   - Trigger `NCDs` (or `ALL`) from `/sync` for the current fiscal year (`2570`) → verify `Terminal` shows `colo=BKK` and commits rows; click again to confirm `/api/sync/touch` skip.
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

1. Create a `0600` environment file **outside** the repository:

   ```bash
   mkdir -p ~/.config/3doctor-sync
   cat <<'ENV' > ~/.config/3doctor-sync/prod.env
   WORKER_URL=https://<production-worker-domain>
   SYNC_RUNNER_TOKEN=<production-sync-runner-token>
   ENV
   chmod 600 ~/.config/3doctor-sync/prod.env
   ```

2. Configure `systemd --user` timers (recommended on Linux workstations) or `crontab -e`:

   The host clock must use the `Asia/Bangkok` time zone, or add `Asia/Bangkok` to the end of each `OnCalendar` value.

   - **Daily 4-module sync (`08:00 ICT`):**
     - `~/.config/systemd/user/3doctor-sync.service`:
       ```ini
       [Unit]
       Description=3Doctor Dashboard Daily Sync (4 modules)
       After=network-online.target
       Wants=network-online.target

       [Service]
       Type=oneshot
       WorkingDirectory=/path/to/3doctor-dashboard
       EnvironmentFile=%h/.config/3doctor-sync/prod.env
       ExecStart=/usr/bin/env bash -lc 'node scripts/th-sync-runner.mjs --module ALL'
       StandardOutput=journal
       StandardError=journal
       ```
     - `~/.config/systemd/user/3doctor-sync.timer`:
       ```ini
       [Unit]
       Description=Run 3Doctor Dashboard Daily Sync (08:00 ICT)

       [Timer]
       OnCalendar=*-*-* 08:00:00
       Persistent=true

       [Install]
       WantedBy=timers.target
       ```
   - **Weekly Personal Registry incremental refresh (Sunday `03:00 ICT`):**
     - `~/.config/systemd/user/3doctor-personal-sync.service`:
       ```ini
       [Unit]
       Description=3Doctor Dashboard Weekly Personal Registry Refresh
       After=network-online.target
       Wants=network-online.target

       [Service]
       Type=oneshot
       WorkingDirectory=/path/to/3doctor-dashboard
       EnvironmentFile=%h/.config/3doctor-sync/prod.env
       ExecStart=/usr/bin/env bash -lc 'node scripts/th-sync-runner.mjs --module PERSONAL --detail-limit 2000 --refresh-older-than-days 30 --detail-batch-size 15 --batch-delay-ms 1000'
       StandardOutput=journal
       StandardError=journal
       ```
     - `~/.config/systemd/user/3doctor-personal-sync.timer`:
       ```ini
       [Unit]
       Description=Run 3Doctor Personal Registry Incremental Refresh weekly (Sunday 03:00 ICT)

       [Timer]
       OnCalendar=Sun *-*-* 03:00:00
       RandomizedDelaySec=15m
       Persistent=true

       [Install]
       WantedBy=timers.target
       ```

   Enable both with `systemctl --user daemon-reload && systemctl --user enable --now 3doctor-sync.timer 3doctor-personal-sync.timer`.

   Or via `crontab -e`:

   ```cron
   # Dashboard 4 modules (NCDS, CARB, ELDERLY_WAIT, ELDERLY_OK) — daily 08:00 ICT
   0 8 * * * bash -lc 'set -a; source ~/.config/3doctor-sync/prod.env; set +a; cd /path/to/3doctor-dashboard && node scripts/th-sync-runner.mjs --module ALL' >> ~/.config/3doctor-sync/sync.log 2>&1

   # Optional: Personal Registry weekly incremental refresh — Sunday 03:00 ICT
   0 3 * * 0 bash -lc 'set -a; source ~/.config/3doctor-sync/prod.env; set +a; cd /path/to/3doctor-dashboard && node scripts/th-sync-runner.mjs --module PERSONAL --detail-limit 2000 --refresh-older-than-days 30 --detail-batch-size 15 --batch-delay-ms 1000' >> ~/.config/3doctor-sync/personal-sync.log 2>&1
   ```

The runner automatically computes the current Thai fiscal year (`Asia/Bangkok`, UTC+7) and rolls over on **October 1 00:00:00 ICT** (`2569` → `2570` → `2571`, ...).

### 7.1 จับคู่หน่วยบริการใหม่ (Forced Re-Resolve)

`ELDERLY_OK` service units are resolved while rows are ingested, so the Content-Hash Skip keeps the old mapping when only the unit or registry data has improved. `--force` skips `/api/sync/touch` and ingests the unchanged dataset again.

1. In `/admin` → `หน่วยบริการ`, resolve every unmapped `hospcode` banner first. Tier 2.5 joins through `units.hospcode9`. The script does not enforce this.
2. Note the current `ยังไม่ระบุหน่วยบริการ` count for the year.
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
- Never add `--force` to the systemd timers (or cron entries) above.
- `--force` accepts only `NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK` or `ELDERLY`. To fetch registry details again, use `--force-refresh` with `--module PERSONAL_DETAIL`.

---

## 8. Emergency Admin CLI Operations (Fallback to `/admin` Portal)

Routine management of `users`, `units`, Song District `areas` (8 subdistricts / 85 villages), and `audit_log` is performed through the live `SUPER_ADMIN` **`/admin`** Portal ([ADR-0009](adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md)). Retain these Wrangler CLI commands for initial bootstrap or emergency recovery:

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
2. Pause the Thailand host cron job (`crontab -e`) while diagnosing any Worker/D1 issue.
3. Inspect Cloudflare Workers Observability logs and D1 `sync_runs` (`SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT 20;`).
4. Note: `sync_run_id` atomic staging guarantees that any mid-sync failure leaves previously committed D1 data 100% intact.
