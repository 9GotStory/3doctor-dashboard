-- 3Doctor Dashboard — The title lines and the headers of a source file (#183, ADR-0027)
--
-- `title_lines_json` holds the two lines above the header row, and `headers_json` the name of every
-- stored column in the order of the file. Both are JSON arrays of text.
--
-- NULL means that the run was staged before this migration, or by a sync host that is not updated
-- yet.
--
-- The Worker deployed before this change does not read or write the columns, so apply this first.

ALTER TABLE sync_runs ADD COLUMN title_lines_json TEXT;
ALTER TABLE sync_runs ADD COLUMN headers_json TEXT;
