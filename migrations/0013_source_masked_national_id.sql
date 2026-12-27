-- 3Doctor Dashboard — The source-masked national ID of the elderly lists (#184, ADR-0027)
--
-- Both elderly lists now keep `เลขบัตรประชาชน` as the source masks it: the first 8 digits and 5 X.
-- The CHECK on that header name goes. The new one looks at values: no text of a row holds 13 digits
-- in a row, under whatever header. It turns every digit into 0 and looks for 13 of them, because D1
-- refuses a GLOB pattern with 13 digit classes (50 bytes at most).
--
-- SQLite cannot change a CHECK, so both tables are rebuilt with every row, column and index.
-- `ncds_records` and `carb_records` are untouched.
--
-- `sync_runs.cut_id_count` is the number of cells of the file that held a full national ID, which
-- the parser cut to the masked form. It is 0 for a run of a sync host that is not updated yet.
--
-- The Worker deployed before this change stores no national ID and does not read or write the new
-- column, so apply this first. Do not apply while a sync is running.

CREATE TABLE elderly_wait_records_v3 (
  budget_year TEXT NOT NULL CHECK (
    length(budget_year) = 4
    AND budget_year GLOB '[0-9][0-9][0-9][0-9]'
    AND CAST(budget_year AS INTEGER) BETWEEN 2565 AND 2650
  ),
  sync_run_id TEXT NOT NULL REFERENCES sync_runs (run_id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL CHECK (row_index >= 0),
  tambon TEXT NOT NULL DEFAULT '',
  record_json TEXT NOT NULL,
  unit_code TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (sync_run_id, tambon, row_index),
  CONSTRAINT no_full_national_id CHECK (
    instr(
      replace(replace(replace(replace(replace(replace(replace(replace(replace(
        tambon || '|' || record_json,
        '1', '0'), '2', '0'), '3', '0'), '4', '0'), '5', '0'), '6', '0'), '7', '0'), '8', '0'), '9', '0'),
      '0000000000000'
    ) = 0
  )
) WITHOUT ROWID;

INSERT INTO elderly_wait_records_v3 (
  budget_year, sync_run_id, row_index, tambon, record_json, unit_code
)
SELECT budget_year, sync_run_id, row_index, tambon, record_json, unit_code
FROM elderly_wait_records;

DROP TABLE elderly_wait_records;
ALTER TABLE elderly_wait_records_v3 RENAME TO elderly_wait_records;

CREATE INDEX idx_elderly_wait_run_unit_tambon
  ON elderly_wait_records (budget_year, sync_run_id, unit_code, tambon);

CREATE TABLE elderly_ok_records_v3 (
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
  unit_code TEXT NOT NULL DEFAULT '',
  record_json TEXT,
  PRIMARY KEY (sync_run_id, tambon, row_index),
  CONSTRAINT no_full_national_id CHECK (
    instr(
      replace(replace(replace(replace(replace(replace(replace(replace(replace(
        tambon || '|' || prefix || '|' || full_name || '|' || birth_year_be || '|' || summary_result
          || '|' || screener || '|' || dim1 || '|' || dim2 || '|' || dim3 || '|' || dim4 || '|' || dim5
          || '|' || dim6 || '|' || dim7 || '|' || dim8 || '|' || dim9 || '|' || coalesce(record_json, ''),
        '1', '0'), '2', '0'), '3', '0'), '4', '0'), '5', '0'), '6', '0'), '7', '0'), '8', '0'), '9', '0'),
      '0000000000000'
    ) = 0
  )
) WITHOUT ROWID;

INSERT INTO elderly_ok_records_v3 (
  budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be,
  summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9,
  unit_code, record_json
)
SELECT
  budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be,
  summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9,
  unit_code, record_json
FROM elderly_ok_records;

DROP TABLE elderly_ok_records;
ALTER TABLE elderly_ok_records_v3 RENAME TO elderly_ok_records;

CREATE INDEX idx_elderly_ok_run_unit_tambon
  ON elderly_ok_records (budget_year, sync_run_id, unit_code, tambon);

ALTER TABLE sync_runs
  ADD COLUMN cut_id_count INTEGER NOT NULL DEFAULT 0 CHECK (cut_id_count >= 0);
