-- 3Doctor Dashboard — First day each item of an อสม. was seen done (#200, ADR-0028 decision 11)
--
-- `volunteer_item_first_done` has one row per fiscal year, job, service unit, name of an อสม. and
-- item. The sync writes it and rows are only added. Two อสม. of one name in a unit share a row.
--
-- `unit_code` is '' for a row without a service unit, and only then `tambon` is filled.
-- `name` is prefix and name as the source writes them, `name_key` the form used for matching.
-- `item` is the place of the item in the order of the source:
--   NCDS 0 self-screening, 1 screening citizens, 2 advice, 3 อสค., 4 home visit, 5 campaign
--   CARB 0 counting for themselves, 1 counting for citizens
-- `first_seen_on` is a day in Thai time. `done_at_start` = 1 means that the item was already done
-- when recording of that job and year began, so the day is not the day of the work.
--
-- `sync_meta.items_recorded_since` is the day on which recording of a job and year began. The
-- record itself cannot tell: in October a first sync can find nothing done and add no row.
--
-- The Worker deployed before this change uses neither, so apply this first.

CREATE TABLE IF NOT EXISTS volunteer_item_first_done (
  budget_year TEXT NOT NULL CHECK (length(budget_year) = 4 AND budget_year GLOB '[0-9][0-9][0-9][0-9]'),
  module_key TEXT NOT NULL,
  unit_code TEXT NOT NULL DEFAULT '',
  tambon TEXT NOT NULL DEFAULT '',
  name_key TEXT NOT NULL CHECK (name_key != ''),
  name TEXT NOT NULL,
  item INTEGER NOT NULL,
  first_seen_on TEXT NOT NULL CHECK (first_seen_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  done_at_start INTEGER NOT NULL CHECK (done_at_start IN (0, 1)),
  CHECK (unit_code = '' OR tambon = ''),
  CHECK ((module_key = 'NCDS' AND item BETWEEN 0 AND 5) OR (module_key = 'CARB' AND item BETWEEN 0 AND 1)),
  PRIMARY KEY (budget_year, module_key, unit_code, tambon, name_key, item)
) WITHOUT ROWID;

ALTER TABLE sync_meta ADD COLUMN items_recorded_since TEXT;
