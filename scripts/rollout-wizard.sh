#!/usr/bin/env bash
# 3Doctor Dashboard v6.x — Interactive Rollout & Cutover Wizard (ADR-0007)
#
# Guides a human operator step-by-step through Cloudflare D1 provisioning,
# Worker Secret configuration, Google Cloud Console OAuth parallel-run setup,
# legacy 2569 Sheets import, Staging live QA, Production cutover, and Thailand
# host systemd timers.
#
# Safety invariants:
#   - Every remote/mutating action requires explicit [y/N] confirmation.
#   - Never prints, logs, or writes secrets to tracked files.
#   - Requires `pnpm verify` + `pnpm preflight:<env>` before any remote deploy.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

if [[ -t 1 ]]; then
  BOLD=$'\033[1m'
  DIM=$'\033[2m'
  GREEN=$'\033[32m'
  YELLOW=$'\033[33m'
  RED=$'\033[31m'
  CYAN=$'\033[36m'
  RESET=$'\033[0m'
else
  BOLD="" DIM="" GREEN="" YELLOW="" RED="" CYAN="" RESET=""
fi

header() {
  printf "\n%s════════════════════════════════════════════════════════════════════%s\n" "$CYAN" "$RESET"
  printf "%s  %s%s\n" "$BOLD" "$1" "$RESET"
  printf "%s════════════════════════════════════════════════════════════════════%s\n\n" "$CYAN" "$RESET"
}

info() { printf "%sℹ%s %s\n" "$CYAN" "$RESET" "$1"; }
ok()   { printf "%s✅%s %s\n" "$GREEN" "$RESET" "$1"; }
warn() { printf "%s⚠️%s %s\n" "$YELLOW" "$RESET" "$1"; }
err()  { printf "%s❌%s %s\n" "$RED" "$RESET" "$1" >&2; }

confirm() {
  local prompt="$1"
  local reply=""
  read -r -p "${BOLD}${prompt} [y/N]: ${RESET}" reply
  [[ "$reply" =~ ^[Yy]$ ]]
}

pause_continue() {
  local prompt="${1:-Press Enter once you have completed this step...}"
  read -r -p "${DIM}${prompt}${RESET}" _
}

read_wrangler_d1_name() {
  local target_env="$1"
  node -e '
    const fs = require("node:fs");
    const raw = fs.readFileSync("wrangler.jsonc", "utf8");
    const cleaned = raw.replace(/^\s*\/\/.*$/gm, "").replace(/,\s*([}\]])/g, "$1");
    const cfg = JSON.parse(cleaned);
    const db = (cfg.env?.[process.argv[1]]?.d1_databases ?? []).find((d) => d.binding === "DB");
    process.stdout.write(db?.database_name ?? "");
  ' "$target_env"
}

check_prereqs() {
  header "Phase 0: Local Prerequisites & Offline Verification"

  local missing=0
  for bin in node pnpm curl; do
    if ! command -v "$bin" >/dev/null 2>&1; then
      err "Required command not found: $bin"
      missing=1
    fi
  done
  if [[ "$missing" -ne 0 ]]; then
    exit 1
  fi

  local node_major
  node_major="$(node -p 'process.versions.node.split(".")[0]')"
  if [[ "$node_major" != "26" ]]; then
    warn "Expected Node.js 26 (.nvmrc), found $(node -v)"
  else
    ok "Node.js $(node -v) & pnpm $(pnpm -v)"
  fi

  if confirm "Run offline quality gate (pnpm verify) and secret scan (gitleaks) now?"; then
    pnpm verify
    if command -v gitleaks >/dev/null 2>&1; then
      gitleaks dir . --redact=100
      ok "Offline verification and Gitleaks passed"
    else
      warn "gitleaks not installed on PATH; install gitleaks and run: gitleaks dir . --redact=100"
    fi
  else
    warn "Skipped offline gate (make sure pnpm verify passes before deploying!)"
  fi

  if confirm "Check Wrangler Cloudflare authentication (wrangler whoami)?"; then
    if ! pnpm exec wrangler whoami; then
      warn "Not logged into Wrangler. Run: pnpm exec wrangler login"
      pause_continue "Press Enter after running 'pnpm exec wrangler login' in another terminal..."
    fi
  fi
}

provision_d1_for_env() {
  local target_env="$1"
  local default_db_name="3doctor-dashboard-db-${target_env}"

  info "Target environment: ${BOLD}${target_env}${RESET} (recommended D1 name: ${default_db_name})"
  if confirm "Create Cloudflare D1 database '${default_db_name}' now?"; then
    pnpm exec wrangler d1 create "$default_db_name"
    printf "\n"
    warn "Copy the printed database_name and database_id into wrangler.jsonc under env.${target_env}.d1_databases[0]."
    pause_continue "Press Enter after updating wrangler.jsonc for ${target_env}..."
  else
    info "Skipped creation for ${target_env} (assuming already provisioned)."
  fi

  if pnpm "preflight:${target_env}"; then
    ok "Preflight passed for ${target_env}"
  else
    err "Preflight failed for ${target_env}. Update wrangler.jsonc and re-run: pnpm preflight:${target_env}"
    return 1
  fi
}

configure_secrets_for_env() {
  local target_env="$1"
  local secrets=(
    "OAUTH_CLIENT_ID"
    "OAUTH_CLIENT_SECRET"
    "LOGIN_PID"
    "LOGIN_PASSWORD"
    "SYNC_RUNNER_TOKEN"
    "PERSONAL_PII_KEY"
  )

  info "Worker Secrets required for ${BOLD}${target_env}${RESET}: ${secrets[*]}"
  info "Tip: generate distinct 256-bit SYNC_RUNNER_TOKEN and PERSONAL_PII_KEY values per environment with: openssl rand -hex 32"
  warn "Skip PERSONAL_PII_KEY if ${target_env} already has one: replacing it makes stored national IDs unreadable."

  if confirm "Run 'wrangler secret put' interactively for all ${#secrets[@]} secrets on ${target_env}?"; then
    for key in "${secrets[@]}"; do
      printf "\n"
      info "Setting ${BOLD}${key}${RESET} on env=${target_env} (input is masked by Wrangler)..."
      if confirm "  Set ${key} on ${target_env}?"; then
        pnpm exec wrangler secret put "$key" --env "$target_env"
      else
        info "  Skipped ${key}"
      fi
    done
    ok "Secret configuration step complete for ${target_env}"
  fi
}

deploy_and_verify_env() {
  local target_env="$1"
  local db_name
  db_name="$(read_wrangler_d1_name "$target_env")"

  header "Deploy & Verify: ${target_env^^} (D1: ${db_name:-UNSET})"

  pnpm "preflight:${target_env}"

  info "Migrations in this repository (already-applied ones are skipped):"
  local migration
  for migration in migrations/*.sql; do
    printf "  - %s\n" "${migration#migrations/}"
  done
  if confirm "Apply pending remote D1 migrations to ${target_env}?"; then
    pnpm exec wrangler d1 migrations apply DB --remote --env "$target_env"
    ok "Remote D1 migrations applied to ${target_env}"
  fi

  if confirm "Import USERS, UNITS & 2569 baseline from a local Google Sheets .xlsx export into ${target_env}?"; then
    local workbook_path=""
    read -r -p "Path to local exported Google Sheets .xlsx (outside repo, e.g. /tmp/legacy-2569.xlsx): " workbook_path
    if [[ -z "$workbook_path" || ! -f "$workbook_path" ]]; then
      err "File not found: ${workbook_path}"
    else
      info "Running local importer with --execute-remote --confirm-remote (strips เลขบัตรประชาชน automatically)..."
      node scripts/import-legacy-sheets.mjs \
        --workbook "$workbook_path" \
        --year 2569 \
        --db "$db_name" \
        --env "$target_env" \
        --execute-remote \
        --confirm-remote
      ok "Legacy import completed for ${target_env}"
    fi
  fi

  if confirm "Build & deploy Cloudflare Worker + Static Assets to ${target_env} (pnpm deploy:${target_env})?"; then
    pnpm "deploy:${target_env}"
    ok "Deployed ${target_env}"
  fi

  local worker_name="3doctor"
  if [[ "$target_env" == "staging" ]]; then
    worker_name="3doctor-staging"
  fi
  local worker_url=""
  read -r -p "Enter deployed ${target_env} Worker URL (e.g. https://${worker_name}.<subdomain>.workers.dev, or leave blank to skip): " worker_url
  worker_url="${worker_url%/}"

  if [[ -n "$worker_url" ]]; then
    info "Checking ${worker_url}/api/health ..."
    curl -fsS "${worker_url}/api/health"
    printf "\n"
    info "Confirm the JSON response shows ok:true, database:\"connected\", and colo:\"BKK\"."

    printf "\n%sGoogle Cloud Console OAuth Callback (Parallel-Run Coexistence):%s\n" "$BOLD" "$RESET"
    printf "  Add Authorized redirect URI: %s%s/auth/callback%s\n" "$CYAN" "$worker_url" "$RESET"
    printf "  Keep existing legacy URI:    %shttps://3doctor-dashboard.pages.dev/auth/callback%s\n\n" "$DIM" "$RESET"
    pause_continue "Press Enter after verifying the Google Cloud Console Redirect URI..."

    if confirm "Run a live TH Sync Runner test (scripts/th-sync-runner.mjs --dry-run) against ${worker_url}?"; then
      local runner_token=""
      read -r -s -p "Paste SYNC_RUNNER_TOKEN for ${target_env} (input hidden): " runner_token
      printf "\n"
      if [[ -n "$runner_token" ]]; then
        WORKER_URL="$worker_url" SYNC_RUNNER_TOKEN="$runner_token" \
          node scripts/th-sync-runner.mjs --module NCDS --dry-run
        ok "TH Sync Runner dry-run succeeded against ${target_env}"
      else
        warn "Empty token — skipped runner test."
      fi
    fi

    printf "\n%sLive QA Checklist for %s:%s\n" "$BOLD" "$target_env" "$RESET"
    printf "  [ ] Login via Google OAuth + PKCE as SUPER_ADMIN -> verify /, /personal, /admin and /sync\n"
    printf "  [ ] Login as UNIT_ADMIN / STAFF -> verify Service-Unit Scoping (full names, own unit only) + /personal, /admin, /sync denied\n"
    printf "  [ ] Instant revocation test -> set users.active = 0 in D1 -> next request returns 401 immediately\n"
    printf "  [ ] Verify that D1 refuses a full เลขบัตรประชาชน in both elderly tables (docs/deployment.md)\n"
    printf "  [ ] Run Manual Sync from /sync -> verify X-CF-Colo=BKK & Terminal progress\n\n"
    pause_continue "Press Enter when ${target_env} live QA is complete..."
  fi
}

print_timers_and_closeout() {
  header "Phase 4: Thailand Host Auto-Sync & Cutover Closeout"

  cat <<'EOF'
1) Configure Auto-Sync on your Thailand workstation / mini-PC / VPS:

   Create a restricted env file (0600, OUTSIDE this git repository):
     mkdir -p ~/.config/3doctor-sync
     cat <<'ENV' > ~/.config/3doctor-sync/prod.env
     WORKER_URL=https://<your-production-worker-domain>
     SYNC_RUNNER_TOKEN=<your-production-sync-runner-token>
     ENV
     chmod 600 ~/.config/3doctor-sync/prod.env

   Create the sync checkout and install both systemd --user timers by following
   docs/deployment.md section 7 (this wizard does not install them):
     - 3doctor-sync.timer           daily 08:00 ICT          --module ALL
     - 3doctor-personal-sync.timer  weekly Sunday 03:00 ICT  --module PERSONAL

   Check them with:
     systemctl --user list-timers '3doctor*'

2) Parallel-Run Rollback Window (7 days):
   - Keep legacy GAS @160 (`gas-deployed/v5.7.0`) and `https://3doctor-dashboard.pages.dev`
     accessible read-only for 7 days after Production cutover.

3) Final Verification:
   - Run: pnpm verify
   - Run: gitleaks git . --redact=100
EOF
}

main() {
  header "3Doctor Dashboard v6.x — Cloudflare Workers + D1 Rollout Wizard"
  info "Repository: ${REPO_ROOT}"
  info "Architecture: ADR-0007 | Runbook: docs/deployment.md"

  check_prereqs

  header "Phase 1: Provision Cloudflare D1 Databases & Preflight"
  provision_d1_for_env "staging" || true
  if confirm "Also provision Production D1 now?"; then
    provision_d1_for_env "production" || true
  fi

  header "Phase 2: Configure Worker Secrets"
  configure_secrets_for_env "staging"
  if confirm "Also configure Production Worker Secrets now?"; then
    configure_secrets_for_env "production"
  fi

  header "Phase 3: Staging & Production Deploy + Live BKK Sync QA"
  if confirm "Proceed with Staging migration, legacy 2569 import, deploy & QA?"; then
    deploy_and_verify_env "staging"
  fi

  if confirm "Proceed with Production migration, legacy 2569 import, deploy & cutover?"; then
    deploy_and_verify_env "production"
  fi

  print_timers_and_closeout
  ok "Rollout Wizard finished."
}

main "$@"
