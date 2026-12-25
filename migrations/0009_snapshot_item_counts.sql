-- 3Doctor Dashboard — Per-item and people counts in the daily snapshot (#81, ADR-0012)
--
-- `0008` keeps only an average per job, so what moved between two days cannot be told per item.
-- These columns hold head counts per service unit and day (zero PII). Elderly screened, at risk
-- and waiting are already there since `0008`.
--
-- NULL means not recorded: a day captured before this migration, or a job the unit had no rows in.

ALTER TABLE unit_progress_snapshots ADD COLUMN ncds_done_self_screen INTEGER CHECK (ncds_done_self_screen >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN ncds_done_citizen_screen INTEGER CHECK (ncds_done_citizen_screen >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN ncds_done_advice INTEGER CHECK (ncds_done_advice >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN ncds_done_osk INTEGER CHECK (ncds_done_osk >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN ncds_done_home_visit INTEGER CHECK (ncds_done_home_visit >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN ncds_done_campaign INTEGER CHECK (ncds_done_campaign >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN ncds_not_started INTEGER CHECK (ncds_not_started >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN ncds_citizens_screened INTEGER CHECK (ncds_citizens_screened >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN carb_done_self INTEGER CHECK (carb_done_self >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN carb_done_invite INTEGER CHECK (carb_done_invite >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN carb_not_started INTEGER CHECK (carb_not_started >= 0);
ALTER TABLE unit_progress_snapshots ADD COLUMN carb_citizens_invited INTEGER CHECK (carb_citizens_invited >= 0);
