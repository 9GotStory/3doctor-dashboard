-- 3Doctor Dashboard — Weekly registry aggregates per service unit (#118, ADR-0022)
--
-- One row per service unit and complete registry refresh, by the day it started (Asia/Bangkok date).
-- `unit_code` is '' for the people whose unit cannot be resolved, so that the rows of a day add up
-- to the district. Head counts only: no name, national ID, address, phone number or personal key.
-- What each column counts is defined in ADR-0021, and only people with details fetched count.

CREATE TABLE IF NOT EXISTS personal_unit_snapshots (
  snapshot_date TEXT NOT NULL CHECK (snapshot_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  unit_code TEXT NOT NULL DEFAULT '',
  people INTEGER NOT NULL CHECK (people >= 0),
  aged60 INTEGER NOT NULL CHECK (aged60 >= 0),
  aged80 INTEGER NOT NULL CHECK (aged80 >= 0),
  homebound INTEGER NOT NULL CHECK (homebound >= 0),
  bedridden INTEGER NOT NULL CHECK (bedridden >= 0),
  dependents_without_three_doctors INTEGER NOT NULL CHECK (dependents_without_three_doctors >= 0),
  aged60_without_group INTEGER NOT NULL CHECK (aged60_without_group >= 0),
  missing_doctor1 INTEGER NOT NULL CHECK (missing_doctor1 >= 0),
  missing_doctor2 INTEGER NOT NULL CHECK (missing_doctor2 >= 0),
  missing_doctor3 INTEGER NOT NULL CHECK (missing_doctor3 >= 0),
  with_phone INTEGER NOT NULL CHECK (with_phone >= 0),
  with_disease INTEGER NOT NULL CHECK (with_disease >= 0),
  homes INTEGER NOT NULL CHECK (homes >= 0),
  homes_with_osk INTEGER NOT NULL CHECK (homes_with_osk >= 0),
  captured_at TEXT NOT NULL,
  PRIMARY KEY (snapshot_date, unit_code)
) WITHOUT ROWID;
