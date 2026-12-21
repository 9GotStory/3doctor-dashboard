-- 3Doctor Dashboard v6.0.0 — Initial Cloudflare D1 Schema (ADR-0007)
-- 11 tables:
--   Fixed operational: users, units, audit_log
--   Auth transient/session: oauth_states, sessions
--   Multi-year sync coordination: sync_runs, sync_meta
--   Multi-year partitioned datasets: ncds_records, carb_records,
--     elderly_wait_records, elderly_ok_records
--
-- Security & PDPA Invariants:
--   - sessions stores ONLY 64-char lowercase SHA-256 hex digest (token_hash),
--     enforced at the DB layer so raw cookie tokens can never be stored.
--   - elderly_wait_records stores ZERO Thai national IDs (เลขบัตรประชาชน is stripped
--     before ingest and blocked by CHECK constraint).
--   - sync_meta.active_run_id uses ON DELETE RESTRICT so pruning sync_runs can never
--     silently wipe active live data.
--   - Dataset tables enforce UNIQUE (sync_run_id, row_index) for idempotent chunk retries
--     and omit AUTOINCREMENT to conserve D1 Free Tier's 100k row-writes/day budget.
--   - All multi-year tables enforce Thai Buddhist Era fiscal years in 2565..2650.

CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  tambon TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'UNIT_ADMIN', 'STAFF')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  unit_code TEXT NOT NULL DEFAULT '',
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_users_active_role
  ON users (active, role);

CREATE TABLE IF NOT EXISTS units (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tambon TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_units_active_tambon
  ON units (active, tambon);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp_ict TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at
  ON audit_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_action_created
  ON audit_log (action, created_at DESC);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires_at
  ON oauth_states (expires_at);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY CHECK (
    length(token_hash) = 64
    AND token_hash NOT GLOB '*[^0-9a-f]*'
  ),
  user_email TEXT NOT NULL REFERENCES users (email) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_email
  ON sessions (user_email);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
  ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS sync_runs (
  run_id TEXT PRIMARY KEY,
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  module_key TEXT NOT NULL CHECK (
    module_key IN ('NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK')
  ),
  status TEXT NOT NULL CHECK (status IN ('staged', 'committed', 'aborted')),
  content_hash TEXT NOT NULL DEFAULT '',
  expected_rows INTEGER NOT NULL DEFAULT 0 CHECK (expected_rows >= 0),
  received_rows INTEGER NOT NULL DEFAULT 0 CHECK (received_rows >= 0),
  actor_email TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'console' CHECK (source IN ('console', 'runner', 'import')),
  colo TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  finished_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_sync_runs_year_module_status
  ON sync_runs (budget_year, module_key, status);

CREATE TABLE IF NOT EXISTS sync_meta (
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  module_key TEXT NOT NULL CHECK (
    module_key IN ('NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK')
  ),
  active_run_id TEXT REFERENCES sync_runs (run_id) ON DELETE RESTRICT,
  content_hash TEXT NOT NULL DEFAULT '',
  row_count INTEGER NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  updated_at TEXT NOT NULL DEFAULT '-',
  last_run TEXT NOT NULL DEFAULT '-',
  last_status TEXT NOT NULL DEFAULT 'unknown',
  PRIMARY KEY (budget_year, module_key)
);

CREATE INDEX IF NOT EXISTS idx_sync_meta_active
  ON sync_meta (active_run_id, budget_year);

CREATE TABLE IF NOT EXISTS ncds_records (
  id INTEGER PRIMARY KEY,
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  sync_run_id TEXT NOT NULL REFERENCES sync_runs (run_id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL CHECK (row_index >= 0),
  tambon TEXT NOT NULL DEFAULT '',
  record_json TEXT NOT NULL,
  UNIQUE (sync_run_id, row_index)
);

CREATE INDEX IF NOT EXISTS idx_ncds_year_run_tambon
  ON ncds_records (budget_year, sync_run_id, tambon, row_index);

CREATE TABLE IF NOT EXISTS carb_records (
  id INTEGER PRIMARY KEY,
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  sync_run_id TEXT NOT NULL REFERENCES sync_runs (run_id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL CHECK (row_index >= 0),
  tambon TEXT NOT NULL DEFAULT '',
  record_json TEXT NOT NULL,
  UNIQUE (sync_run_id, row_index)
);

CREATE INDEX IF NOT EXISTS idx_carb_year_run_tambon
  ON carb_records (budget_year, sync_run_id, tambon, row_index);

CREATE TABLE IF NOT EXISTS elderly_wait_records (
  id INTEGER PRIMARY KEY,
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  sync_run_id TEXT NOT NULL REFERENCES sync_runs (run_id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL CHECK (row_index >= 0),
  tambon TEXT NOT NULL DEFAULT '',
  record_json TEXT NOT NULL CHECK (instr(record_json, '"เลขบัตรประชาชน"') = 0),
  UNIQUE (sync_run_id, row_index)
);

CREATE INDEX IF NOT EXISTS idx_elderly_wait_year_run_tambon
  ON elderly_wait_records (budget_year, sync_run_id, tambon, row_index);

CREATE TABLE IF NOT EXISTS elderly_ok_records (
  id INTEGER PRIMARY KEY,
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  sync_run_id TEXT NOT NULL REFERENCES sync_runs (run_id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL CHECK (row_index >= 0),
  tambon TEXT NOT NULL DEFAULT '',
  prefix TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL DEFAULT '',
  birth_year_be TEXT NOT NULL DEFAULT '',
  summary_result TEXT NOT NULL DEFAULT '',
  screener TEXT NOT NULL DEFAULT '',
  dim1 TEXT NOT NULL DEFAULT '',
  dim2 TEXT NOT NULL DEFAULT '',
  dim3 TEXT NOT NULL DEFAULT '',
  dim4 TEXT NOT NULL DEFAULT '',
  dim5 TEXT NOT NULL DEFAULT '',
  dim6 TEXT NOT NULL DEFAULT '',
  dim7 TEXT NOT NULL DEFAULT '',
  dim8 TEXT NOT NULL DEFAULT '',
  dim9 TEXT NOT NULL DEFAULT '',
  UNIQUE (sync_run_id, row_index)
);

CREATE INDEX IF NOT EXISTS idx_elderly_ok_year_run_row
  ON elderly_ok_records (budget_year, sync_run_id, row_index);

CREATE INDEX IF NOT EXISTS idx_elderly_ok_year_run_tambon_summary
  ON elderly_ok_records (budget_year, sync_run_id, tambon, summary_result, row_index);

CREATE INDEX IF NOT EXISTS idx_elderly_ok_year_run_summary_row
  ON elderly_ok_records (budget_year, sync_run_id, summary_result, row_index);
