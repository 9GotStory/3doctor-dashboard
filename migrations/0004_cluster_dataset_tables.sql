-- 3Doctor Dashboard — D1 Dataset Write-Amplification Fix (amends ADR-0007, #27)
--
-- Every sync rewrites a whole module, so D1's per-row write cost multiplies quickly.
-- D1 bills +1 row written per index entry; the original layout cost 5 writes per
-- `elderly_ok_records` row (table + UNIQUE + 3 indexes) and 3 per row elsewhere.
--
-- The 4 dataset tables become WITHOUT ROWID tables clustered on
-- (sync_run_id, tambon, row_index), with no secondary index: 1 write per row.
-- Tambon-scoped reads (UNIT_ADMIN / STAFF) stay a narrow primary-key range scan.
--
-- Behaviour kept:
--   - An identical chunk retry stays idempotent (same run, tambon and row_index).
--   - CHECK constraints (fiscal year, row_index, PDPA zero-storage) and the
--     ON DELETE CASCADE from sync_runs are unchanged.
-- Behaviour changed:
--   - UNIQUE (sync_run_id, row_index) is gone. The same row_index sent under two
--     tambons is now caught at commit, where COUNT(*) must equal expected_rows.
--   - The unused surrogate `id` column is dropped.
--
-- The deployed Worker needs no change. Do not apply while a sync is running.

CREATE TABLE ncds_records_v2 (
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  sync_run_id TEXT NOT NULL REFERENCES sync_runs (run_id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL CHECK (row_index >= 0),
  tambon TEXT NOT NULL DEFAULT '',
  record_json TEXT NOT NULL,
  PRIMARY KEY (sync_run_id, tambon, row_index)
) WITHOUT ROWID;

INSERT INTO ncds_records_v2 (budget_year, sync_run_id, row_index, tambon, record_json)
SELECT budget_year, sync_run_id, row_index, tambon, record_json
FROM ncds_records;

DROP TABLE ncds_records;
ALTER TABLE ncds_records_v2 RENAME TO ncds_records;

CREATE TABLE carb_records_v2 (
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  sync_run_id TEXT NOT NULL REFERENCES sync_runs (run_id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL CHECK (row_index >= 0),
  tambon TEXT NOT NULL DEFAULT '',
  record_json TEXT NOT NULL,
  PRIMARY KEY (sync_run_id, tambon, row_index)
) WITHOUT ROWID;

INSERT INTO carb_records_v2 (budget_year, sync_run_id, row_index, tambon, record_json)
SELECT budget_year, sync_run_id, row_index, tambon, record_json
FROM carb_records;

DROP TABLE carb_records;
ALTER TABLE carb_records_v2 RENAME TO carb_records;

CREATE TABLE elderly_wait_records_v2 (
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  sync_run_id TEXT NOT NULL REFERENCES sync_runs (run_id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL CHECK (row_index >= 0),
  tambon TEXT NOT NULL DEFAULT '',
  record_json TEXT NOT NULL CHECK (instr(record_json, '"เลขบัตรประชาชน"') = 0),
  PRIMARY KEY (sync_run_id, tambon, row_index)
) WITHOUT ROWID;

INSERT INTO elderly_wait_records_v2 (budget_year, sync_run_id, row_index, tambon, record_json)
SELECT budget_year, sync_run_id, row_index, tambon, record_json
FROM elderly_wait_records;

DROP TABLE elderly_wait_records;
ALTER TABLE elderly_wait_records_v2 RENAME TO elderly_wait_records;

CREATE TABLE elderly_ok_records_v2 (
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
  PRIMARY KEY (sync_run_id, tambon, row_index)
) WITHOUT ROWID;

INSERT INTO elderly_ok_records_v2 (
  budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be,
  summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9
)
SELECT
  budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be,
  summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9
FROM elderly_ok_records;

DROP TABLE elderly_ok_records;
ALTER TABLE elderly_ok_records_v2 RENAME TO elderly_ok_records;
