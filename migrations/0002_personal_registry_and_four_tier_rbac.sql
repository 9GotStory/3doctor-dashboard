-- 3Doctor Dashboard v6.1.0 — Personal Registry & Four-Tier RBAC (ADR-0008)
--
-- Changes:
--   1. Expand `users.role` CHECK constraint from 3-tier to 4-tier RBAC:
--      ('SUPER_ADMIN', 'ADMIN', 'UNIT_ADMIN', 'STAFF') while preserving all existing
--      users and foreign-keyed `sessions` rows.
--   2. Add optional `hospcode9` column + index to `units` so 3doctor's 9-digit
--      service unit codes (`GAxxxxxxx`) can map to Thai unit names via LEFT JOIN.
--   3. Create master non-fiscal-year `personal_records` and single-row
--      `personal_sync_meta` tables for 2-Stage Incremental Resumable Sync.
--
-- Security & PDPA Invariants (ADR-0008):
--   - Plaintext 13-digit Thai national IDs are NEVER stored in D1.
--   - `cid_encrypted` and `doctor1_cid_encrypted` store AES-256-GCM ciphertext
--     encrypted via Worker Secret `PERSONAL_PII_KEY`.
--   - `cid_masked` stores display-safe masked format (`X-XXXX-XXXXX-XX-X`).
--   - `cid_hmac` stores 64-char HMAC-SHA-256 hex blind index for exact 13-digit lookup.
--   - `elderly_wait_records` zero-storage invariant from ADR-0007 remains unchanged.

PRAGMA defer_foreign_keys = ON;

CREATE TABLE users_v2 (
  email TEXT PRIMARY KEY,
  tambon TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ADMIN', 'UNIT_ADMIN', 'STAFF')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  unit_code TEXT NOT NULL DEFAULT '',
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT INTO users_v2 (email, tambon, role, active, unit_code, added_at, notes, updated_at)
SELECT email, tambon, role, active, unit_code, added_at, notes, updated_at FROM users;

DROP TABLE users;
ALTER TABLE users_v2 RENAME TO users;

CREATE INDEX IF NOT EXISTS idx_users_active_role
  ON users (active, role);

ALTER TABLE units ADD COLUMN hospcode9 TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_units_hospcode9
  ON units (hospcode9);

CREATE TABLE IF NOT EXISTS personal_records (
  personal_id TEXT PRIMARY KEY,
  cid_masked TEXT NOT NULL DEFAULT '',
  cid_encrypted TEXT NOT NULL DEFAULT '',
  cid_hmac TEXT NOT NULL DEFAULT '',
  list_status TEXT NOT NULL DEFAULT '',
  hospcode TEXT NOT NULL DEFAULT '',
  prefix TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  sex TEXT NOT NULL DEFAULT '',
  birth_day TEXT NOT NULL DEFAULT '',
  birth_month TEXT NOT NULL DEFAULT '',
  birth_year_be TEXT NOT NULL DEFAULT '',
  telephone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  moo TEXT NOT NULL DEFAULT '',
  soi TEXT NOT NULL DEFAULT '',
  road TEXT NOT NULL DEFAULT '',
  tambon TEXT NOT NULL DEFAULT '',
  amphoe TEXT NOT NULL DEFAULT '',
  changwat TEXT NOT NULL DEFAULT '',
  doctor1_name TEXT NOT NULL DEFAULT '',
  doctor1_tel TEXT NOT NULL DEFAULT '',
  doctor1_cid_encrypted TEXT NOT NULL DEFAULT '',
  doctor2_name TEXT NOT NULL DEFAULT '',
  doctor2_tel TEXT NOT NULL DEFAULT '',
  doctor3_name TEXT NOT NULL DEFAULT '',
  doctor3_tel TEXT NOT NULL DEFAULT '',
  elderly_group TEXT NOT NULL DEFAULT '',
  osk_status TEXT NOT NULL DEFAULT '',
  diseases_json TEXT NOT NULL DEFAULT '[]',
  list_hash TEXT NOT NULL DEFAULT '',
  detail_hash TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  last_scan_id TEXT NOT NULL DEFAULT '',
  list_synced_at TEXT NOT NULL DEFAULT '',
  detail_synced_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_personal_active_hospcode
  ON personal_records (is_active, hospcode, tambon, personal_id);

CREATE INDEX IF NOT EXISTS idx_personal_active_tambon
  ON personal_records (is_active, tambon, hospcode, personal_id);

CREATE INDEX IF NOT EXISTS idx_personal_active_detail_pending
  ON personal_records (is_active, detail_synced_at, personal_id);

CREATE INDEX IF NOT EXISTS idx_personal_active_status
  ON personal_records (is_active, list_status, hospcode);

CREATE INDEX IF NOT EXISTS idx_personal_active_elderly_osk
  ON personal_records (is_active, elderly_group, osk_status);

CREATE INDEX IF NOT EXISTS idx_personal_cid_hmac
  ON personal_records (cid_hmac);

CREATE INDEX IF NOT EXISTS idx_personal_active_scan
  ON personal_records (is_active, last_scan_id);

CREATE TABLE IF NOT EXISTS personal_sync_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  records_total INTEGER NOT NULL DEFAULT 0 CHECK (records_total >= 0),
  active_count INTEGER NOT NULL DEFAULT 0 CHECK (active_count >= 0),
  detail_synced_count INTEGER NOT NULL DEFAULT 0 CHECK (detail_synced_count >= 0),
  last_list_sync_at TEXT NOT NULL DEFAULT '-',
  last_detail_sync_at TEXT NOT NULL DEFAULT '-',
  last_status TEXT NOT NULL DEFAULT 'unknown',
  last_colo TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT OR IGNORE INTO personal_sync_meta (id) VALUES (1);
