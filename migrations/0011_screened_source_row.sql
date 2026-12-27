-- 3Doctor Dashboard — The whole source row of a screened person (#182, ADR-0027)
--
-- `record_json` holds every named column of the file except `เลขบัตรประชาชน`, as in the other three
-- dataset tables. The columns that figures are computed from stay as they are.
--
-- NULL means that the row was stored before this migration, or by a sync host that is not updated
-- yet. NULL passes the CHECK, which is the one of `elderly_wait_records`.
--
-- The Worker deployed before this change does not read or write the column, so apply this first.

ALTER TABLE elderly_ok_records
  ADD COLUMN record_json TEXT CHECK (instr(record_json, '"เลขบัตรประชาชน"') = 0);
