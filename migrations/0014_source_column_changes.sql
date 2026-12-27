-- 3Doctor Dashboard — Columns that come and go in a source file (#185, ADR-0027)
--
-- `column_changes_json` holds what differs from the columns of the run that was in use when this
-- one was staged: {"added": [...], "removed": [...]}. The ซิงก์ข้อมูล page shows it for as long as
-- the run is in use.
--
-- NULL means nothing to report: no difference, a first run, or columns that nobody knows.
--
-- The Worker deployed before this change does not read or write the column, so apply this first.

ALTER TABLE sync_runs ADD COLUMN column_changes_json TEXT;
