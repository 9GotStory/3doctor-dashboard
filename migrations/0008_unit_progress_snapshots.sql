-- 3Doctor Dashboard v6.5.0 — Daily Unit Progress Snapshots (ADR-0012, Phase 4B)
--
-- Stores lightweight aggregate-only daily per-unit coverage & risk snapshots
-- (`Asia/Bangkok` YYYY-MM-DD) captured automatically on `POST /api/sync/commit`
-- and `POST /api/sync/touch` (~18-19 rows/day, zero PII) to power lazy-loaded
-- progress trend charts.

CREATE TABLE IF NOT EXISTS unit_progress_snapshots (
  budget_year TEXT NOT NULL CHECK (length(budget_year) = 4 AND budget_year GLOB '[0-9][0-9][0-9][0-9]'),
  snapshot_date TEXT NOT NULL CHECK (length(snapshot_date) = 10 AND snapshot_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  unit_code TEXT NOT NULL DEFAULT '',
  ncds_total INTEGER NOT NULL DEFAULT 0 CHECK (ncds_total >= 0),
  ncds_avg_percent REAL NOT NULL DEFAULT 0 CHECK (ncds_avg_percent >= 0 AND ncds_avg_percent <= 100),
  carb_total INTEGER NOT NULL DEFAULT 0 CHECK (carb_total >= 0),
  carb_avg_percent REAL NOT NULL DEFAULT 0 CHECK (carb_avg_percent >= 0 AND carb_avg_percent <= 100),
  elderly_screened INTEGER NOT NULL DEFAULT 0 CHECK (elderly_screened >= 0),
  elderly_normal INTEGER NOT NULL DEFAULT 0 CHECK (elderly_normal >= 0),
  elderly_risk INTEGER NOT NULL DEFAULT 0 CHECK (elderly_risk >= 0),
  elderly_wait INTEGER NOT NULL DEFAULT 0 CHECK (elderly_wait >= 0),
  elderly_coverage_percent REAL NOT NULL DEFAULT 0 CHECK (elderly_coverage_percent >= 0 AND elderly_coverage_percent <= 100),
  elderly_risk_percent REAL NOT NULL DEFAULT 0 CHECK (elderly_risk_percent >= 0 AND elderly_risk_percent <= 100),
  captured_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (budget_year, snapshot_date, unit_code)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_unit_progress_snapshots_year_unit_date
  ON unit_progress_snapshots (budget_year, unit_code, snapshot_date);
